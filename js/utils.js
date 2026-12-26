/* utils.js — أدوات صغيرة مشتركة: قراءة الأرقام والتواريخ وتنسيقها.
   كل ملف في المشروع يضيف جزءًا إلى كائن واحد اسمه FG حتى تتعاون الملفات معًا. */
(function (root) {
  "use strict";
  const FG = (root.FG = root.FG || {});

  // يحوّل النص إلى رقم، ويقبل الأرقام العربية (٣٥٫٥) والفاصلة. يرجع NaN إذا كان النص غير صالح.
  function parseNum(text) {
    let s = String(text == null ? "" : text).trim();
    s = s
      .replace(/[٠-٩]/g, (d) => d.charCodeAt(0) - 0x0660)
      .replace(/[۰-۹]/g, (d) => d.charCodeAt(0) - 0x06f0)
      .replace(/٫/g, ".")
      .replace(/[٬\s]/g, "")
      .replace(/،/g, ",");
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) s = s.replace(/,/g, ""); // 85,000 = خمسة وثمانون ألفًا
    else if (/^\d+,\d+$/.test(s)) s = s.replace(",", "."); // 2,18 = 2.18
    return /^\d+(\.\d+)?$|^\.\d+$/.test(s) ? Number(s) : NaN;
  }

  // تاريخ اليوم حسب توقيت جهازك (وليس توقيت غرينتش كما كان في النسخة القديمة).
  function localDate(d) {
    d = d || new Date();
    const p = (n) => String(n).padStart(2, "0");
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  function isDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false;
    const [y, m, d] = s.split("-").map(Number);
    const t = new Date(y, m - 1, d);
    return t.getFullYear() === y && t.getMonth() === m - 1 && t.getDate() === d;
  }

  function daysAgo(n, from) {
    const d = from ? new Date(from) : new Date();
    d.setDate(d.getDate() - n);
    return localDate(d);
  }

  function fmt(n, digits) {
    if (n == null || !Number.isFinite(n)) return "—";
    return n.toLocaleString("en-US", { minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0 });
  }

  // يعزل التاريخ داخل الجملة العربية حتى لا يظهر مقلوبًا (02-11-2026 بدل 2026-11-02)
  const bidi = (s) => String(s).replace(/\b\d{4}-\d{2}(-\d{2})?\b/g, "\u2066$&\u2069");

  function uid() {
    return Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 9);
  }

  FG.utils = { parseNum, localDate, isDate, daysAgo, fmt, bidi, uid };
  if (typeof module !== "undefined") module.exports = FG;
})(typeof window !== "undefined" ? window : globalThis);
