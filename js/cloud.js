/* cloud.js — الحفظ السحابي الخاص بكل مستخدم (في نسخة الموقع على claude.ai).
   كل تعبئة ورحلة مستند مستقل، فلا يمسح جهازٌ ما سجّله جهاز آخر.
   المسار data/users/<رقمك>/ خاص بك وحدك، حتى لو شاركت رابط الموقع. */
(function (root) {
  "use strict";
  const FG = (root.FG = root.FG || {});
  const S = FG.storage, U = FG.utils;
  const KINDS = ["fills", "trips", "experiments"];
  const MAX_BACKUPS = 10, PART = 60000;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // onChange(data, info): تصل عند كل تغيير من أي جهاز. info.confirmed تعني أن السحابة أكدت النسخة.
  function create({ db, uid, onChange, onLost, timeout = 20000 }) {
    const profile = db.doc("data/users/" + uid + "/profile");
    const cols = {}, raw = {}, sure = {};
    KINDS.forEach((k) => (cols[k] = profile.collection(k)));
    const backups = profile.collection("backups");
    let lost = false, lastBackup = null; // تاريخ آخر نسخة تلقائية

    const confirmed = () => ["settings", ...KINDS].every((k) => sure[k]);

    function emit() {
      if (!["settings", ...KINDS].every((k) => k in raw)) return;
      const n = S.normalize(raw);
      onChange(n.data, { confirmed: confirmed(), skipped: n.skipped });
    }
    const fail = () => { if (!lost) { lost = true; onLost(); } };

    function start() {
      profile.onSnapshot((d) => { raw.settings = d.exists ? d.data() : {}; if (!d.metadata.fromCache) sure.settings = true; emit(); }, fail);
      KINDS.forEach((k) => cols[k].onSnapshot((q) => {
        raw[k] = q.docs.map((d) => ({ ...d.data(), id: d.id }));
        if (!q.metadata.fromCache) sure[k] = true;
        emit();
      }, fail));
    }

    // محاولة كتابة واحدة، مع إعادة المحاولة عند الضغط المؤقت فقط.
    async function attempt(fn) {
      for (let n = 0; ; n++) {
        try {
          return await Promise.race([fn(), wait(timeout).then(() => { throw { code: "timeout" }; })]);
        } catch (e) {
          if (n >= 4 || !["unavailable", "resource_exhausted"].includes(e && e.code)) throw e;
          await wait(400 * 2 ** n + Math.random() * 300);
        }
      }
    }

    async function pool(items, fn) {
      const queue = [...items], errors = [];
      await Promise.all(Array.from({ length: 4 }, async () => {
        while (queue.length && !errors.length) { try { await fn(queue.shift()); } catch (e) { errors.push(e); } }
      }));
      if (errors.length) throw errors[0];
    }

    const explain = (e) => {
      const code = e && e.code;
      if (code === "timeout") return "لم يصل تأكيد الحفظ. تحقق من الإنترنت وراجع السجل قبل إعادة المحاولة.";
      if (code === "quota_exceeded") return "مساحة قاعدة البيانات ممتلئة. صدّر نسخة احتياطية أولًا.";
      if (code === "invalid_argument") return "لا تملك صلاحية الحفظ في هذا الموقع.";
      return "لم تُحفظ البيانات! تحقق من الإنترنت ثم حاول مرة أخرى.";
    };

    async function headers() {
      const q = await attempt(() => backups.get());
      return q.docs.map((d) => ({ ...d.data(), id: d.id })).sort((a, b) => (a.time < b.time ? 1 : -1));
    }

    async function backup(data) {
      const list = await headers(), now = new Date(), id = "b" + now.getTime();
      const json = JSON.stringify(data), parts = [];
      for (let i = 0; i < json.length; i += PART) parts.push(json.slice(i, i + PART));
      const doc = backups.doc(id);
      // الأجزاء أولًا ثم العنوان: فلا تظهر في القائمة نسخة ناقصة
      for (let i = 0; i < parts.length; i++) await attempt(() => doc.collection("parts").doc("p" + i).set({ text: parts[i] }));
      await attempt(() => doc.set({ time: now.toISOString(), date: U.localDate(now), fills: data.fills.length, trips: data.trips.length, parts: parts.length }));
      for (const old of list.slice(MAX_BACKUPS - 1)) {
        await attempt(() => backups.doc(old.id).delete());
        for (let i = 0; i < old.parts; i++) await attempt(() => backups.doc(old.id).collection("parts").doc("p" + i).delete());
      }
    }

    async function save(prev, next, force) {
      if (lost) return { ok: false, error: "انقطع الاتصال بقاعدة البيانات. أعد فتح الموقع." };
      if (!confirmed()) return { ok: false, error: "لم يكتمل تحميل سجلاتك بعد. انتظر لحظة ثم حاول." };
      const ops = S.diff(prev, next);
      const today = U.localDate(), hasData = KINDS.some((k) => prev[k].length);
      if (hasData && (force || lastBackup !== today)) {
        try {
          if (!force) { const h = await headers(); if (h[0]) lastBackup = h[0].date; }
          if (force || lastBackup !== today) await backup(prev);
          lastBackup = today;
        } catch (e) {
          if (force) return { ok: false, error: "تعذر أخذ نسخة احتياطية قبل العملية، فلم نغيّر شيئًا." };
        }
      }
      try {
        await pool(ops, (op) => attempt(() => {
          const ref = op.kind === "settings" ? profile : cols[op.kind].doc(op.id);
          return op.value === null ? ref.delete() : ref.set(op.value);
        }));
        return { ok: true };
      } catch (e) { return { ok: false, error: explain(e) }; }
    }

    async function getBackup(id) {
      const head = await attempt(() => backups.doc(id).get());
      if (!head.exists) return null;
      let json = "";
      for (let i = 0; i < head.data().parts; i++) {
        const p = await attempt(() => backups.doc(id).collection("parts").doc("p" + i).get());
        if (!p.exists) return null;
        json += p.data().text;
      }
      return S.normalize(JSON.parse(json)).data;
    }

    return { start, save, listBackups: headers, getBackup };
  }

  FG.cloud = { create };
  if (typeof module !== "undefined") module.exports = FG;
})(typeof window !== "undefined" ? window : globalThis);
