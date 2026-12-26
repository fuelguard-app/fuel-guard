/* storage.js — حفظ البيانات داخل المتصفح مع حماية من الفقد:
   1) نقل بيانات النسخة القديمة (fuelData) دون حذفها.
   2) التأكد بعد كل حفظ من أن البيانات كُتبت فعلًا.
   3) نسخة احتياطية تلقائية لكل يوم استخدام (آخر 7 أيام).
   4) إذا تلفت البيانات: يُحفظ التالف جانبًا وتُستعاد آخر نسخة سليمة. */
(function (root) {
  "use strict";
  const FG = (root.FG = root.FG || {});
  const U = FG.utils;
  const KEY = "fuelGuard.v2";
  const BACKUPS = "fuelGuard.backups";
  const CORRUPT = "fuelGuard.corrupt";
  const OLD_KEY = "fuelData"; // مفتاح النسخة الأولى
  const VERSION = 3; // 3: أضاف الصيانة وتفاصيل الطريق. بيانات الإصدار 2 تُقرأ كما هي
  const MAX_BACKUPS = 7;

  const LISTS = ["fills", "trips", "experiments", "maintenance"];

  function defaults() {
    return {
      app: "fuel-guard",
      version: VERSION,
      fills: [],
      trips: [],
      experiments: [],
      maintenance: [],
      settings: { carName: "Mazda 6", carYear: "2021", engine: "", tankLiters: 62, currency: "ريال", lastExport: "", color: "blue", look: "photo", odo: null },
    };
  }

  const pos = (n) => (typeof n === "number" ? n : U.parseNum(n));
  const optional = (n) => { const v = n == null || n === "" ? NaN : pos(n); return v > 0 ? v : null; };
  const text = (s, max) => String(s == null ? "" : s).slice(0, max || 200);

  // المعرّف يُستخدم كاسم مستند في السحابة، فنقبل الحروف الآمنة فقط
  const safeId = (id) => (/^[A-Za-z0-9_-]{1,60}$/.test(id) ? id : U.uid());

  function cleanFill(f) {
    if (!f || !U.isDate(f.date)) return null;
    const odometer = pos(f.odometer), liters = pos(f.liters), price = pos(f.price);
    if (!(odometer > 0 && liters > 0 && price > 0)) return null;
    return {
      id: safeId(f.id), date: f.date, odometer, liters, price,
      full: f.full === true || f.full === "yes", missed: f.missed === true, note: text(f.note),
    };
  }
  function cleanTrip(t) {
    if (!t || !U.isDate(t.date) || !(pos(t.km) > 0)) return null;
    return {
      id: safeId(t.id), date: t.date, name: text(t.name, 80), km: pos(t.km),
      startOdo: optional(t.startOdo), endOdo: optional(t.endOdo), minutes: optional(t.minutes),
      lPer100: optional(t.lPer100), type: ["city", "highway", "mixed"].includes(t.type) ? t.type : "mixed",
      from: text(t.from, 40), to: text(t.to, 40), road: text(t.road, 60),
      source: t.source === "obd" ? "obd" : "manual", // جاهز لرحلات OBD-II مستقبلًا
    };
  }
  function cleanExperiment(e) {
    if (!e || !U.isDate(e.date) || !(pos(e.odometer) > 0) || !e.name) return null;
    return { id: safeId(e.id), name: text(e.name, 80), date: e.date, odometer: pos(e.odometer) };
  }

  const SERVICE = ["oil", "oilFilter", "airFilter", "cabinFilter", "tireRotate", "tirePressure", "tires", "brakes", "sparkPlugs", "brakeFluid", "coolant", "battery", "other"];
  function cleanService(m) {
    if (!m || !U.isDate(m.date) || !(pos(m.odometer) > 0)) return null;
    return {
      id: safeId(m.id), type: SERVICE.includes(m.type) ? m.type : "other", date: m.date, odometer: pos(m.odometer),
      cost: optional(m.cost), nextKm: optional(m.nextKm), nextMonths: optional(m.nextMonths), note: text(m.note),
    };
  }

  /* الفرق بين نسختين كقائمة عمليات صغيرة. نحفظ السجل الذي تغيّر فقط،
     فلا يمسح تعديلٌ من جهازٍ ما أُضيف من جهاز آخر. value=null تعني الحذف. */
  function diff(prev, next) {
    const ops = [], same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    LISTS.forEach((kind) => {
      const old = new Map(prev[kind].map((x) => [x.id, x])), now = new Map(next[kind].map((x) => [x.id, x]));
      now.forEach((x, id) => { if (!old.has(id) || !same(old.get(id), x)) ops.push({ kind, id, value: x }); });
      old.forEach((x, id) => { if (!now.has(id)) ops.push({ kind, id, value: null }); });
    });
    if (!same(prev.settings, next.settings)) ops.push({ kind: "settings", id: "", value: next.settings });
    return ops;
  }
  function apply(data, ops) {
    const out = JSON.parse(JSON.stringify(data));
    ops.forEach((o) => {
      if (o.kind === "settings") { out.settings = o.value; return; }
      out[o.kind] = out[o.kind].filter((x) => x.id !== o.id);
      if (o.value) out[o.kind].push(o.value);
    });
    out.fills.sort((a, b) => a.odometer - b.odometer);
    out.experiments.sort((a, b) => a.odometer - b.odometer);
    return out;
  }

  // ينظف أي بيانات قادمة من الحفظ أو الاستيراد، ويعدّ السجلات غير الصالحة بدل إخفائها.
  function normalize(raw) {
    const out = defaults();
    let skipped = 0;
    const list = (arr, fn) => (Array.isArray(arr) ? arr : []).map(fn).filter((x) => x || (skipped++, false));
    out.fills = list(raw.fills, cleanFill).sort((a, b) => a.odometer - b.odometer);
    out.trips = list(raw.trips, cleanTrip);
    out.experiments = list(raw.experiments, cleanExperiment);
    out.maintenance = list(raw.maintenance, cleanService);
    const s = raw.settings || {};
    out.settings = {
      carName: text(s.carName, 40) || "Mazda 6", carYear: text(s.carYear, 10),
      engine: ["na", "turbo"].includes(s.engine) ? s.engine : "",
      tankLiters: optional(s.tankLiters) || 62, currency: text(s.currency, 12) || "ريال",
      lastExport: U.isDate(s.lastExport) ? s.lastExport : "",
      color: /^[a-z]{1,12}$/.test(s.color) ? s.color : "blue",
      look: s.look === "draw" ? "draw" : "photo",
      odo: s.odo && pos(s.odo.value) > 0 && U.isDate(s.odo.date) ? { value: pos(s.odo.value), date: s.odo.date } : null,
    };
    return { data: out, skipped };
  }

  function looksValid(o) {
    return !!o && typeof o === "object" && Array.isArray(o.fills);
  }

  function create(backend) {
    let blocked = ""; // إذا امتلأت بسبب، نمنع الكتابة حتى لا نكتب فوق بيانات لا نفهمها

    function readBackups() {
      try {
        const b = JSON.parse(backend.getItem(BACKUPS) || "[]");
        return Array.isArray(b) ? b.filter((x) => x && looksValid(x.data)) : [];
      } catch (e) { return []; }
    }

    function load() {
      blocked = "";
      let raw;
      try { raw = backend.getItem(KEY); } catch (e) {
        blocked = "المتصفح يمنع الحفظ. قد تكون في وضع التصفح الخاص.";
        return { data: defaults(), notice: blocked, error: true };
      }
      if (raw) {
        let parsed = null;
        try { parsed = JSON.parse(raw); } catch (e) { /* تالف: يعالج بالأسفل */ }
        if (looksValid(parsed)) {
          if (parsed.version > VERSION) {
            blocked = "بياناتك محفوظة بإصدار أحدث من البرنامج. حدّث الملفات أولًا؛ أوقفنا الحفظ لحمايتها.";
            return { data: normalize(parsed).data, notice: blocked, error: true };
          }
          const n = normalize(parsed);
          if (n.skipped) {
            backend.setItem(CORRUPT, raw);
            return { data: n.data, notice: "سجلات غير صالحة لم تُعرض، عددها: " + n.skipped + ". احتفظنا بنسخة من الأصل.", error: true };
          }
          return { data: n.data };
        }
        try { backend.setItem(CORRUPT, raw); } catch (e) {
          blocked = "البيانات تالفة وتعذر حفظ نسخة منها، لذلك أوقفنا الحفظ لحمايتها.";
          return { data: defaults(), notice: blocked, error: true };
        }
        const last = readBackups()[0];
        return last
          ? { data: normalize(last.data).data, notice: "البيانات الرئيسية كانت تالفة، فاستعدنا نسخة يوم " + last.date + ".", error: true }
          : { data: defaults(), notice: "البيانات المحفوظة تالفة ولا توجد نسخة احتياطية. احتفظنا بالأصل التالف. استورد نسختك إن وجدت.", error: true };
      }
      // لا توجد بيانات جديدة: هل توجد بيانات من النسخة القديمة؟
      const old = backend.getItem(OLD_KEY);
      if (old) {
        try {
          const n = normalize({ fills: JSON.parse(old) });
          if (n.data.fills.length) {
            const res = save(n.data);
            return {
              data: n.data, error: !res.ok || n.skipped > 0,
              notice: "نُقلت تعبئات النسخة القديمة، عددها: " + n.data.fills.length +
                (n.skipped ? "، وتعذر نقل: " + n.skipped : "") + ". البيانات القديمة ما زالت في مكانها.",
            };
          }
        } catch (e) { return { data: defaults(), notice: "وجدنا بيانات قديمة لكنها غير قابلة للقراءة، ولم نغيّرها.", error: true }; }
      }
      return { data: defaults() };
    }

    function backupPrevious(force) {
      let prev;
      try { prev = JSON.parse(backend.getItem(KEY)); } catch (e) { return true; }
      if (!looksValid(prev)) return true;
      let list = readBackups();
      const today = U.localDate();
      if (!force && list[0] && list[0].date === today) return true;
      list.unshift({ date: today, time: new Date().toISOString(), data: prev });
      list = list.slice(0, MAX_BACKUPS);
      while (list.length) {
        try { backend.setItem(BACKUPS, JSON.stringify(list)); return true; } catch (e) { list.pop(); }
      }
      return false;
    }

    // force=true: يأخذ نسخة احتياطية قبل العمليات الكبيرة مثل الاستيراد والمسح.
    function save(data, force) {
      if (blocked) return { ok: false, error: blocked };
      try {
        if (!backupPrevious(force) && force) return { ok: false, error: "تعذر أخذ نسخة احتياطية قبل العملية، فلم نغيّر شيئًا." };
        const json = JSON.stringify(data);
        backend.setItem(KEY, json);
        if (backend.getItem(KEY) !== json) throw new Error("verify");
        return { ok: true };
      } catch (e) {
        return { ok: false, error: "لم تُحفظ البيانات! قد تكون مساحة المتصفح ممتلئة. صدّر نسخة احتياطية الآن." };
      }
    }

    function parseImport(json) {
      let o;
      try { o = JSON.parse(json); } catch (e) { return { ok: false, error: "الملف ليس نسخة FUEL GUARD صالحة." }; }
      if (Array.isArray(o)) o = { fills: o }; // صيغة النسخة القديمة
      if (!looksValid(o)) return { ok: false, error: "الملف لا يحتوي على بيانات تعبئة." };
      if (o.version > VERSION) return { ok: false, error: "الملف من إصدار أحدث من البرنامج." };
      const n = normalize(o);
      if (LISTS.every((k) => !n.data[k].length))
        return { ok: false, error: "لا توجد سجلات صالحة في الملف." };
      return { ok: true, data: n.data, skipped: n.skipped, hasSettings: !!o.settings };
    }

    // دمج: يضيف الجديد فقط، ولا يستبدل سجلًا موجودًا عندك.
    function merge(current, incoming) {
      const out = JSON.parse(JSON.stringify(current));
      let added = 0, ignored = 0;
      const add = (key, same) => incoming[key].forEach((x) => {
        if (out[key].some((y) => y.id === x.id || same(x, y))) ignored++;
        else { out[key].push(x); added++; }
      });
      add("fills", (x, y) => x.odometer === y.odometer);
      add("trips", (x, y) => x.date === y.date && x.km === y.km && x.name === y.name);
      add("experiments", (x, y) => x.name === y.name && x.odometer === y.odometer);
      add("maintenance", (x, y) => x.type === y.type && x.odometer === y.odometer);
      out.fills.sort((a, b) => a.odometer - b.odometer);
      return { data: out, added, ignored };
    }

    return { load, save, parseImport, merge, readBackups };
  }

  FG.storage = { create, defaults, normalize, diff, apply, LISTS, SERVICE, KEY, BACKUPS, OLD_KEY, CORRUPT };
  if (typeof module !== "undefined") module.exports = FG;
})(typeof window !== "undefined" ? window : globalThis);
