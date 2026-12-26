/* يجمع المشروع كله في ملف واحد: fuel-guard-single.html
   التشغيل: node tools/build-single.js — لا تعدّل الملف الناتج يدويًا، بل عدّل الأصل ثم أعد البناء. */
const fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");
const font = (css) => css.replace(/url\(\.\.\/(fonts\/[^)]+)\)/g, (_, f) => "url(data:font/woff2;base64," + fs.readFileSync(path.join(root, f)).toString("base64") + ")");
let html = read("index.html").replace(/\?v=\d+"/g, '"')
  .replace(/<link rel="(manifest|apple-touch-icon)"[^>]*>\n/g, "")
  .replace(/<link rel="icon"[^>]*>/, () => '<link rel="icon" href="data:image/svg+xml,' + encodeURIComponent(read("icons/icon.svg")) + '">')
  .replace(/<link rel="stylesheet" href="([^"]+)">/, (_, f) => "<style>\n" + font(read(f)) + "</style>")
  .replace(/<script src="([^"]+)"><\/script>/g, (_, f) => "<script>\n" + read(f).replace(/"img\/(car-\w+\.webp)"/g, (_, n) => '"data:image/webp;base64,' + fs.readFileSync(path.join(root, "img", n)).toString("base64") + '"') + "</script>");
fs.writeFileSync(path.join(root, "fuel-guard-single.html"), html);
console.log("تم إنشاء fuel-guard-single.html");
