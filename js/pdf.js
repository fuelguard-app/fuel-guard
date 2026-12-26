/* pdf.js — ينشئ تقرير PDF داخل جهازك دون خدمة خارجية.
   نرسم كل صفحة على لوحة (canvas) ليظهر النص العربي متصلًا وصحيحًا، ثم نضع الصفحات في ملف PDF. */
(function (root) {
  "use strict";
  const FG = (root.FG = root.FG || {});
  const W = 1240, H = 1754, M = 80; // ورقة A4 بدقة 150 نقطة
  const INK = "#14202e", SOFT = "#566579", LINE = "#d3dae3", GREEN = "#12805d", BLUE = "#1f5fae", WARN = "#b85c00", PALE = "#eef3f7";
  const FONT = 'Alexandria,"Segoe UI",Tahoma,"Geeza Pro","Noto Sans Arabic",Arial,sans-serif';

  function render(model) {
    const pages = [];
    let c, y;
    const text = (s, x, yy, { size = 22, bold, color = INK, align = "right", dir = "rtl" } = {}) => {
      c.font = (bold ? "700 " : "400 ") + size + "px " + FONT;
      c.fillStyle = color; c.textAlign = align; c.direction = dir; c.fillText(FG.utils.bidi(s), x, yy);
    };
    const newPage = () => {
      const cv = document.createElement("canvas");
      cv.width = W; cv.height = H; c = cv.getContext("2d");
      c.fillStyle = "#fff"; c.fillRect(0, 0, W, H);
      pages.push(cv); y = M + 20;
    };
    const need = (h) => { if (y + h > H - M - 20) { newPage(); return true; } return false; };
    const rule = (x1, x2, yy, color = LINE, w = 1, dash = []) => { c.beginPath(); c.setLineDash(dash); c.strokeStyle = color; c.lineWidth = w; c.moveTo(x1, yy); c.lineTo(x2, yy); c.stroke(); c.setLineDash([]); };
    const wrap = (s, max) => {
      const out = []; let line = "";
      s.split(" ").forEach((w) => { const t = line ? line + " " + w : w; if (c.measureText(t).width > max && line) { out.push(line); line = w; } else line = t; });
      return out.concat(line);
    };

    function chart(ch) {
      need(360);
      text(ch.title, W - M, y + 10, { size: 26, bold: true });
      const right = W - M - 80, left = M, top = y + 64, h = 220, p = ch.points;
      if (p.length < (ch.type === "line" ? 2 : 1)) { text("لا توجد بيانات كافية لهذا الرسم.", W - M, y + 56, { color: SOFT }); y += 100; return; }
      const vals = p.map((x) => x.value).concat(ch.ref ? [ch.ref] : []), hi = Math.max(...vals), lo = Math.min(...vals);
      const ticks = FG.charts.niceTicks(ch.type === "bar" ? 0 : Math.max(0, lo - (hi - lo || hi * 0.1) * 0.25), hi);
      const a = ticks[0], b = ticks[ticks.length - 1], Y = (v) => top + h - ((v - a) / (b - a)) * h;
      const band = (right - left) / p.length;
      const TONE = ch.color === "blue" ? BLUE : GREEN;
      const X = (i) => (ch.type === "bar" ? right - band * (i + 0.5) : right - 20 - ((right - left - 40) * i) / (p.length - 1));
      const digits = [0, 1, 2, 3].find((d) => ticks.every((t) => Math.abs(+t.toFixed(d) - t) < 1e-6)) ?? 3;
      ticks.forEach((t) => { rule(left, right, Y(t)); text(FG.utils.fmt(t, digits), right + 12, Y(t) + 7, { size: 18, color: SOFT, align: "left", dir: "ltr" }); });
      const every = Math.ceil(p.length / 9);
      p.forEach((q, i) => { if (i % every === 0) text(q.label, X(i), top + h + 30, { size: 17, color: SOFT, align: "center", dir: "ltr" }); });
      if (ch.type === "bar") p.forEach((q, i) => { const w = Math.min(44, band - 6); c.fillStyle = TONE; c.fillRect(X(i) - w / 2, Y(q.value), w, top + h - Y(q.value)); text(FG.utils.fmt(q.value), X(i), Y(q.value) - 8, { size: 17, align: "center", dir: "ltr" }); });
      if (ch.ref) { rule(left, right, Y(ch.ref), SOFT, 2, [10, 7]); text("المتوسط: " + FG.utils.fmt(ch.ref, ch.digits), left, y + 34, { size: 19, color: SOFT, align: "left" }); }
      if (ch.type === "line") {
        c.beginPath(); c.strokeStyle = TONE; c.lineWidth = 4; c.lineJoin = "round";
        p.forEach((q, i) => (i ? c.lineTo(X(i), Y(q.value)) : c.moveTo(X(i), Y(q.value)))); c.stroke();
        p.forEach((q, i) => { c.beginPath(); c.fillStyle = q.flag ? WARN : TONE; if (q.flag) { c.moveTo(X(i), Y(q.value) - 13); c.lineTo(X(i) + 13, Y(q.value)); c.lineTo(X(i), Y(q.value) + 13); c.lineTo(X(i) - 13, Y(q.value)); } else c.arc(X(i), Y(q.value), 7, 0, 7); c.fill(); });
      }
      y = top + h + 80;
    }

    function table(t) {
      const ws = t.widths || t.heads.map(() => 1), total = ws.reduce((a, b) => a + b, 0), cw = ws.map((w) => (w / total) * (W - 2 * M));
      const at = cw.map((_, i) => W - M - cw.slice(0, i).reduce((a, b) => a + b, 0) - 10);
      // النص الأطول من عموده يُقص بنقاط حتى لا يتداخل مع العمود المجاور
      const fit = (s, i) => { c.font = "400 18px " + FONT; if (c.measureText(s).width <= cw[i] - 14) return s; while (s && c.measureText(s + "…").width > cw[i] - 14) s = s.slice(0, -1); return s + "…"; };
      const head = () => { c.fillStyle = PALE; c.fillRect(M, y - 4, W - 2 * M, 40); t.heads.forEach((s, i) => text(s, at[i], y + 23, { size: 17, bold: true, color: SOFT })); y += 40; };
      need(150); text(t.title, W - M, y + 10, { size: 26, bold: true }); y += 36;
      if (!t.rows.length) { text("لا توجد بيانات في هذه الفترة.", W - M, y + 20, { color: SOFT }); y += 70; return; }
      head();
      t.rows.forEach((r) => { if (need(38)) head(); r.forEach((s, i) => text(fit(String(s), i), at[i], y + 25, { size: 18 })); y += 38; rule(M, W - M, y); });
      if (t.note) { need(40); text(t.note, W - M, y + 26, { size: 18, color: SOFT }); y += 30; }
      y += 50;
    }
    const paragraphs = (list) => list.forEach((n) => { c.font = "400 21px " + FONT; wrap(n, W - 2 * M).forEach((l) => { need(34); text(l, W - M, y, { size: 21 }); y += 34; }); y += 8; });

    newPage();
    c.fillStyle = "#0a0e14"; c.fillRect(0, 0, W, 190);
    const g = c.createLinearGradient(0, 0, W, 0); g.addColorStop(0, "#1fa87c"); g.addColorStop(1, "#3987e5"); c.fillStyle = g; c.fillRect(0, 190, W, 6);
    text("FUEL GUARD", W - M, 88, { size: 42, bold: true, color: "#fff", dir: "ltr" });
    text(model.title, W - M, 142, { size: 25, color: "#dbe5ef" });
    text(model.date, M, 88, { size: 20, color: "#dbe5ef", align: "left", dir: "ltr" });
    if (model.demo) text("بيانات توضيحية وهمية", M, 142, { size: 22, bold: true, color: "#f5a524", align: "left" });
    y = 240;
    const sw = (W - 2 * M - 48) / 4;
    model.stats.forEach((s, i) => {
      const x = W - M - i * (sw + 16);
      c.fillStyle = PALE; c.fillRect(x - sw, y, sw, 130);
      text(s[0], x - 16, y + 34, { size: 19, color: SOFT }); text(s[1], x - 16, y + 76, { size: 29, bold: true }); if (s[2]) text(s[2], x - 16, y + 110, { size: 17, color: SOFT });
    });
    y += 180;
    text("الملخص التنفيذي", W - M, y + 10, { size: 26, bold: true }); y += 50; paragraphs(model.summary); y += 24;
    model.charts.forEach(chart);
    need(130); text("التغيرات غير الطبيعية", W - M, y + 10, { size: 26, bold: true }); y += 50;
    paragraphs(model.notes);
    y += 30;
    model.tables.forEach(table);
    pages.forEach((cv, i) => { c = cv.getContext("2d"); text(i + 1 + " / " + pages.length, W / 2, H - 40, { size: 18, color: SOFT, align: "center", dir: "ltr" }); });
    return pages;
  }

  // يغلّف صور الصفحات بصيغة PDF القياسية
  function assemble(pages) {
    const enc = new TextEncoder(), chunks = [], offsets = [];
    let size = 0;
    const put = (d) => { const b = typeof d === "string" ? enc.encode(d) : d; chunks.push(b); size += b.length; };
    const obj = (n, body, bin) => { offsets[n] = size; put(n + " 0 obj\n" + body); if (bin) { put("\nstream\n"); put(bin); put("\nendstream"); } put("\nendobj\n"); };
    put("%" + "PDF-1.4\n");
    const kids = pages.map((_, i) => 3 + i * 3 + " 0 R").join(" ");
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
    pages.forEach((cv, i) => {
      const n = 3 + i * 3, bin = Uint8Array.from(atob(cv.toDataURL("image/jpeg", 0.9).split(",")[1]), (ch) => ch.charCodeAt(0));
      const draw = enc.encode("q 595.28 0 0 841.89 0 0 cm /I Do Q");
      obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /I ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`);
      obj(n + 1, `<< /Length ${draw.length} >>`, draw);
      obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${W} /Height ${H} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bin.length} >>`, bin);
      cv.width = cv.height = 0; // تحرير ذاكرة الآيفون
    });
    const start = size, count = offsets.length;
    put(`xref\n0 ${count}\n0000000000 65535 f \n` + offsets.slice(1).map((o) => String(o).padStart(10, "0") + " 00000 n \n").join(""));
    put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`);
    return new Blob(chunks, { type: "application/pdf" });
  }

  const ready = () => (document.fonts ? Promise.all([400, 700].map((w) => document.fonts.load(w + " 20px Alexandria", "تقرير 123 AB"))).catch(() => {}) : Promise.resolve());
  FG.pdf = { create: async (model) => { await ready(); return assemble(render(model)); } };
})(window);
