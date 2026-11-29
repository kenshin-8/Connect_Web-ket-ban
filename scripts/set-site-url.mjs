// Thay https://YOUR-DOMAIN bằng tên miền thật trong HTML, sitemap.xml, robots.txt.
// Dùng: npm run set-site-url -- https://ten-mien-cua-ban.com
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const raw = process.argv[2] || "";
let url;
try { url = new URL(raw); } catch { console.error("Cách dùng: npm run set-site-url -- https://ten-mien.com"); process.exit(1); }
if (url.protocol !== "https:") { console.error("Hãy dùng địa chỉ https://"); process.exit(1); }
const site = url.origin;

const files = [...readdirSync(root).filter(f => /\.(html|xml|txt)$/.test(f))];
let changed = 0;
for (const f of files) {
  const p = join(root, f), t = readFileSync(p, "utf8");
  if (!t.includes("https://YOUR-DOMAIN")) continue;
  writeFileSync(p, t.replaceAll("https://YOUR-DOMAIN", site)); changed++;
}
console.log(`Đã cập nhật ${changed} tệp với ${site}`);
