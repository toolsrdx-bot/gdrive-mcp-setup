#!/usr/bin/env node
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
} from "@modelcontextprotocol/sdk/types.js";
import { google } from "googleapis";
import fs from "fs";

const KEY_PATH = process.env.GDRIVE_SA_KEY || `${process.env.HOME}/.config/gdrive-sa/key.json`;

const auth = new google.auth.GoogleAuth({
  keyFile: KEY_PATH,
  scopes: ["https://www.googleapis.com/auth/drive.readonly"],
});
const drive = google.drive({ version: "v3", auth });

const server = new Server(
  { name: "gdrive-sa", version: "1.0.0" },
  { capabilities: { tools: {} } }
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "search",
      description:
        "Search Google Drive files shared with the service account. Uses Drive query syntax (e.g. \"name contains 'workshop'\").",
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "Drive query string, or plain text to match in file names" },
        },
        required: ["query"],
      },
    },
    {
      name: "list",
      description: "List all files/folders visible to the service account (shared with it). Optionally pass a folderId to list that folder's contents.",
      inputSchema: {
        type: "object",
        properties: {
          folderId: { type: "string", description: "Optional Drive folder ID to list contents of" },
        },
      },
    },
    {
      name: "download",
      description: "Download a file by its Drive fileId. Returns text content for text files, or base64 for binary. Provide savePath to write it to disk instead.",
      inputSchema: {
        type: "object",
        properties: {
          fileId: { type: "string", description: "Drive file ID" },
          savePath: { type: "string", description: "Optional absolute path to save the file to" },
        },
        required: ["fileId"],
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args } = req.params;

  if (name === "search") {
    const q = args.query.includes("=") || args.query.includes("contains")
      ? args.query
      : `name contains '${args.query.replace(/'/g, "\\'")}'`;
    const res = await drive.files.list({
      q: `${q} and trashed = false`,
      fields: "files(id, name, mimeType, size, modifiedTime, parents)",
      pageSize: 100,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    return { content: [{ type: "text", text: JSON.stringify(res.data.files, null, 2) }] };
  }

  if (name === "list") {
    const q = args.folderId
      ? `'${args.folderId}' in parents and trashed = false`
      : `trashed = false`;
    const res = await drive.files.list({
      q,
      fields: "files(id, name, mimeType, size, modifiedTime, parents)",
      pageSize: 200,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    return { content: [{ type: "text", text: JSON.stringify(res.data.files, null, 2) }] };
  }

  if (name === "download") {
    const meta = await drive.files.get({ fileId: args.fileId, fields: "name, mimeType", supportsAllDrives: true });
    const res = await drive.files.get(
      { fileId: args.fileId, alt: "media", supportsAllDrives: true },
      { responseType: "arraybuffer" }
    );
    const buf = Buffer.from(res.data);
    if (args.savePath) {
      fs.writeFileSync(args.savePath, buf);
      return { content: [{ type: "text", text: `Saved ${meta.data.name} (${buf.length} bytes) to ${args.savePath}` }] };
    }
    const isText = /^text\/|json|xml|csv/.test(meta.data.mimeType || "");
    return {
      content: [{ type: "text", text: isText ? buf.toString("utf8") : `[binary ${meta.data.mimeType}, ${buf.length} bytes, base64]\n${buf.toString("base64")}` }],
    };
  }

  throw new Error(`Unknown tool: ${name}`);
});

const transport = new StdioServerTransport();
await server.connect(transport);
