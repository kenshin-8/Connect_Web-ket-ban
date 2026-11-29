// Build tùy chọn: minify CSS/JS vào thư mục dist/ (giữ nguyên cấu trúc tệp, không gộp).
// Dùng: npm install && npm run build   → triển khai thư mục dist/ thay vì mã nguồn.
// Chỉ giảm dung lượng; không đổi thứ tự CSS hay hành vi. Hãy chạy `npm test` trên bản dist trước khi đưa lên production.
import { build, transform } from "esbuild";
import { cpSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dist = join(root, "dist");
if (existsSync(dist)) rmSync(dist, { recursive: true });
mkdirSync(dist, { recursive: true });

// 1. Sao chép tệp tĩnh
for (const f of readdirSync(root)) {
  if (/\.(html|xml|txt|webmanifest)$/.test(f) || f === "_headers") cpSync(join(root, f), join(dist, f));
}
cpSync(join(root, "images"), join(dist, "images"), { recursive: true });

// 2. Minify JS (ES module, không bundle để giữ import từ CDN)
await build({
  entryPoints: readdirSync(join(root, "js")).filter(f => f.endsWith(".js")).map(f => join(root, "js", f)),
  outdir: join(dist, "js"), minify: true, format: "esm", target: "es2020", bundle: false, logLevel: "info"
});

// 3. Minify CSS
mkdirSync(join(dist, "css"), { recursive: true });
let before = 0, after = 0;
for (const f of readdirSync(join(root, "css")).filter(f => f.endsWith(".css"))) {
  const src = readFileSync(join(root, "css", f), "utf8");
  const out = await transform(src, { loader: "css", minify: true });
  before += src.length; after += out.code.length;
  writeFileSync(join(dist, "css", f), out.code);
}
console.log(`CSS: ${(before / 1024).toFixed(0)} KB → ${(after / 1024).toFixed(0)} KB`);
