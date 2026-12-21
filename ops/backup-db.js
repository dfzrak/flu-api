import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const root = 'D:\\dsh\\ai-platform';
const dbPath = path.join(root, 'server', 'data', 'platform.db');
const backupDir = path.join(root, 'backups');
fs.mkdirSync(backupDir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 19);
const dest = path.join(backupDir, `platform-${stamp}.db`);

const db = new DatabaseSync(dbPath);
db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
db.close();

const files = fs
  .readdirSync(backupDir)
  .filter((f) => /^platform-.*\.db$/.test(f))
  .sort()
  .reverse();
for (const old of files.slice(14)) {
  fs.unlinkSync(path.join(backupDir, old));
}
console.log(`[backup] ${dest} (kept ${Math.min(14, files.length)} backups)`);
