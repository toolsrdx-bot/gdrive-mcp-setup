#!/usr/bin/env node
// Verify the service-account key and Drive connection before registering with Claude Code.
import { google } from "googleapis";
import fs from "fs";

const KEY_PATH = process.env.GDRIVE_SA_KEY || `${process.env.HOME}/.config/gdrive-sa/key.json`;

if (!fs.existsSync(KEY_PATH)) {
  console.error(`✗ Key not found at ${KEY_PATH}`);
  console.error(`  Set GDRIVE_SA_KEY or place the key at ~/.config/gdrive-sa/key.json`);
  process.exit(1);
}

const key = JSON.parse(fs.readFileSync(KEY_PATH, "utf8"));
console.log(`Key loaded from: ${KEY_PATH}`);
console.log(`  type:          ${key.type}`);
console.log(`  project_id:    ${key.project_id}`);
console.log(`  client_email:  ${key.client_email}   ← share Drive folders with this`);

if (key.type !== "service_account" || !key.private_key) {
  console.error("✗ This is not a valid service-account key JSON.");
  process.exit(1);
}

const auth = new google.auth.GoogleAuth({
  keyFile: KEY_PATH,
  scopes: ["https://www.googleapis.com/auth/drive.readonly"],
});
const drive = google.drive({ version: "v3", auth });

try {
  const res = await drive.files.list({
    q: "trashed = false",
    fields: "files(id, name, mimeType)",
    pageSize: 10,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true,
  });
  const files = res.data.files || [];
  console.log(`\n✓ Connected. Visible items shared with the service account: ${files.length}`);
  if (files.length === 0) {
    console.log("  (empty is expected until you share a folder with the email above)");
  } else {
    for (const f of files) console.log(`  - ${f.name} [${f.mimeType}]`);
  }
} catch (e) {
  console.error(`\n✗ Drive API call failed: ${e.message}`);
  if (String(e.message).includes("has not been used")) {
    console.error("  → Enable the Google Drive API on this key's project in Cloud Console.");
  }
  process.exit(1);
}
