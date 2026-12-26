/* يجهّز مجلد dist-claude للنشر على claude.ai: الملفات نفسها مع تفعيل الحفظ السحابي.
   التشغيل: node tools/build-claude.js */
const fs = require("node:fs"), path = require("node:path");
const root = path.join(__dirname, ".."), out = path.join(root, "dist-claude");
fs.rmSync(out, { recursive: true, force: true });
["css", "js", "fonts", "img"].forEach((d) => fs.cpSync(path.join(root, d), path.join(out, d), { recursive: true }));
const html = fs.readFileSync(path.join(root, "index.html"), "utf8")
  .replace('<html lang="ar" dir="rtl">', '<html lang="ar" dir="rtl" data-host="claude">')
  .replace(/\?v=\d+"/g, '"')
  .replace(/<link rel="(manifest|apple-touch-icon|icon)"[^>]*>\n/g, "");
fs.writeFileSync(path.join(out, "index.html"), html);
console.log("تم تجهيز dist-claude");
