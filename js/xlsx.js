/* xlsx.js — ينشئ ملف Excel حقيقيًا (xlsx) داخل جهازك دون مكتبة خارجية.
   ملف xlsx هو ملف ZIP بداخله صفحات XML. نكتب الأرقام كأرقام حتى تعمل معادلات Excel عليها. */
(function (root) {
  "use strict";
  const FG = (root.FG = root.FG || {});
  const enc = new TextEncoder();
  const TABLE = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = TABLE[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

  function zip(files) {
    const parts = [], central = [];
    let at = 0;
    const rec = (size, fields) => { const v = new DataView(new ArrayBuffer(size)); fields.forEach(([o, n, w]) => (w === 4 ? v.setUint32(o, n, true) : v.setUint16(o, n, true))); return new Uint8Array(v.buffer); };
    files.forEach(([name, text]) => {
      const n = enc.encode(name), d = enc.encode(text), c = crc(d);
      const common = (o) => [[o, 20], [o + 2, 0x800], [o + 8, 0x21], [o + 10, c, 4], [o + 14, d.length, 4], [o + 18, d.length, 4], [o + 22, n.length]];
      parts.push(rec(30, [[0, 0x04034b50, 4], ...common(4)]), n, d);
      central.push(rec(46, [[0, 0x02014b50, 4], [4, 20], ...common(6), [42, at, 4]]), n);
      at += 30 + n.length + d.length;
    });
    const size = central.reduce((s, x) => s + x.length, 0);
    return [...parts, ...central, rec(22, [[0, 0x06054b50, 4], [8, files.length], [10, files.length], [12, size, 4], [16, at, 4]])];
  }

  const esc = (s) => String(s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const col = (i) => (i >= 26 ? String.fromCharCode(64 + Math.floor(i / 26)) : "") + String.fromCharCode(65 + (i % 26));
  function sheet({ heads, rows }) {
    const cell = (v, c, r, bold) => v == null || v === "" ? "" : typeof v === "number" ? `<c r="${col(c)}${r}"><v>${v}</v></c>` : `<c r="${col(c)}${r}" t="inlineStr"${bold ? ' s="1"' : ""}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
    const widths = heads.map((h, i) => Math.min(40, Math.max(12, ...[h, ...rows.map((r) => r[i])].map((x) => String(x ?? "").length + 3))));
    return `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${[heads, ...rows].map((r, i) => `<row r="${i + 1}">${r.map((v, c) => cell(v, c, i + 1, !i)).join("")}</row>`).join("")}</sheetData></worksheet>`;
  }

  function create(sheets) {
    const X = '<?xml version="1.0" encoding="UTF-8"?>', P = "http://schemas.openxmlformats.org/", O = P + "officeDocument/2006/relationships", M = "application/vnd.openxmlformats-officedocument.spreadsheetml.";
    return zip([
      ["[Content_Types].xml", `${X}<Types xmlns="${P}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${M}sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${M}styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${M}worksheet+xml"/>`).join("")}</Types>`],
      ["_rels/.rels", `${X}<Relationships xmlns="${P}package/2006/relationships"><Relationship Id="rId1" Type="${O}/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ["xl/workbook.xml", `${X}<workbook xmlns="${P}spreadsheetml/2006/main" xmlns:r="${O}"><sheets>${sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`],
      ["xl/_rels/workbook.xml.rels", `${X}<Relationships xmlns="${P}package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${O}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${sheets.length + 1}" Type="${O}/styles" Target="styles.xml"/></Relationships>`],
      ["xl/styles.xml", `${X}<styleSheet xmlns="${P}spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf fontId="0"/><xf fontId="1" applyFont="1"/></cellXfs></styleSheet>`],
      ...sheets.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheet(s)]),
    ]);
  }
  FG.xlsx = { create, MIME: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };
  if (typeof module !== "undefined") module.exports = FG;
})(typeof window !== "undefined" ? window : globalThis);
