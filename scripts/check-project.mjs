import { readdir, readFile, access } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
const warnings = new Set();
const counts = { js: 0, html: 0, assets: 0, migrations: 0 };

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (['node_modules', '.git'].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else files.push(full);
  }
  return files;
}

const files = await walk(root);
const relative = (file) => path.relative(root, file).split(path.sep).join('/');

for (const file of files.filter((f) => f.endsWith('.js') || f.endsWith('.mjs'))) {
  counts.js++;
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) failures.push(`JavaScript syntax: ${relative(file)}\n${result.stderr || result.stdout}`);
}

for (const file of files.filter((f) => f.endsWith('.html'))) {
  counts.html++;
  const html = await readFile(file, 'utf8');
  const ids = [...html.matchAll(/\bid\s*=\s*(["'])(.*?)\1/gi)].map((m) => m[2]);
  const seen = new Set();
  for (const id of ids) {
    if (seen.has(id)) failures.push(`Duplicate HTML id in ${relative(file)}: ${id}`);
    seen.add(id);
  }
  const name = relative(file);
  if (!/Content-Security-Policy/i.test(html)) failures.push(`Missing Content-Security-Policy meta in ${name}`);
  if (!/name=["']viewport["']/i.test(html)) failures.push(`Missing viewport meta in ${name}`);
  if (!/name=["']description["']/i.test(html)) failures.push(`Missing meta description in ${name}`);
  if (/<script(?![^>]*\bsrc=)[^>]*>/i.test(html)) failures.push(`Inline <script> (blocked by CSP) in ${name}`);
  if (html.includes('https://YOUR-DOMAIN')) warnings.add('Còn placeholder https://YOUR-DOMAIN — chạy: npm run set-site-url -- https://ten-mien-cua-ban.com');
  for (const match of html.matchAll(/\b(?:src|href)\s*=\s*(["'])(.*?)\1/gi)) {
    const raw = match[2].trim();
    if (!raw || /^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(raw)) continue;
    const local = decodeURIComponent(raw.split(/[?#]/, 1)[0]);
    if (!local) continue;
    counts.assets++;
    try { await access(local.startsWith('/') ? path.join(root, local) : path.resolve(path.dirname(file), local)); }
    catch { failures.push(`Missing local asset in ${relative(file)}: ${raw}`); }
  }
}

const migrationDir = path.join(root, 'supabase', 'migrations');
const migrationFiles = (await readdir(migrationDir)).filter((f) => f.endsWith('.sql'));
counts.migrations = migrationFiles.length;
for (const name of migrationFiles) {
  if (!/^\d{3}_[a-z0-9_]+\.sql$/i.test(name)) {
    failures.push(`Migration filename does not follow NNN_name.sql: ${name}`);
  }
}

const nums = migrationFiles.map((f) => f.slice(0, 3)).sort();
nums.forEach((n, i) => { if (i && n === nums[i - 1]) failures.push(`Duplicate migration number: ${n}`); });

const receiptMigration = await readFile(path.join(root, 'supabase', 'migrations', '025_direct_message_read_receipts.sql'), 'utf8');
if (!/add column if not exists read_at/i.test(receiptMigration) || !/for update to authenticated/i.test(receiptMigration) || !/grant update \(read_at\)/i.test(receiptMigration)) {
  failures.push('Migration 025 phải giới hạn quyền cập nhật trạng thái đã xem ở cột read_at.');
}
const receiptGuard = await readFile(path.join(root, 'supabase', 'migrations', '026_read_receipt_immutability.sql'), 'utf8');
if (!/statement_timestamp\(\)/i.test(receiptGuard) || !/old\.read_at is not null/i.test(receiptGuard) || !/before update of read_at/i.test(receiptGuard)) {
  failures.push('Migration 026 phải tạo timestamp ở máy chủ và khóa chuyển trạng thái read_at một chiều.');
}

const matchChatSource = await readFile(path.join(root, 'js', 'match-chat.js'), 'utf8');
if (!matchChatSource.includes('Đã xem') || !matchChatSource.includes('read_at')) {
  failures.push('Chat 1-1 thiếu luồng trạng thái đã xem.');
}

for (const [file, needle] of [['js/voice.js', 'private: true'], ['js/match-chat.js', 'private: true']]) {
  const src = await readFile(path.join(root, file), 'utf8');
  if (!src.includes(needle)) failures.push(`${file}: kênh Realtime phải là private (Realtime Authorization, migration 022).`);
}
for (const file of files.filter((f) => f.includes(`${path.sep}js${path.sep}`) && f.endsWith('.js'))) {
  const src = await readFile(file, 'utf8');
  if (/service_role|SERVICE_ROLE/.test(src)) failures.push(`Service-role key reference in browser code: ${relative(file)}`);
}

console.log(`Connect static checks: ${counts.js} JS/MJS, ${counts.html} HTML, ${counts.assets} local asset references, ${counts.migrations} migrations.`);
for (const w of warnings) console.warn(`WARN: ${w}`);
if (failures.length) {
  console.error(`\n${failures.length} issue(s) found:`);
  for (const failure of failures) console.error(`\n- ${failure}`);
  process.exitCode = 1;
} else {
  console.log('PASS: JavaScript syntax, HTML IDs, local asset references, and migration naming.');
}
