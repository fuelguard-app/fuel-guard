/* obd.js — تجهيز الربط المستقبلي مع OBD-II (غير متصل بأي سيارة في هذه النسخة).
   الجاهز الآن: فهم ردود جهاز ELM327 القياسية، وحساب الوقود، ومصدر محاكاة للتجربة.
   المتبقي مستقبلًا: كتابة "ناقل" حقيقي (بلوتوث أو USB) بنفس شكل createSimulator. راجع docs/OBD.md */
(function (root) {
  "use strict";
  const FG = (root.FG = root.FG || {});

  // أكواد القراءة القياسية (Mode 01) ومعادلاتها. A وB هما أول بايتين في الرد.
  const PIDS = {
    "05": { key: "coolant", name: "حرارة المحرك", unit: "°م", bytes: 1, calc: (a) => a - 40 },
    "0C": { key: "rpm", name: "دوران المحرك", unit: "د/د", bytes: 2, calc: (a, b) => (a * 256 + b) / 4 },
    "0D": { key: "speed", name: "السرعة", unit: "كم/س", bytes: 1, calc: (a) => a },
    "10": { key: "maf", name: "تدفق الهواء", unit: "غ/ث", bytes: 2, calc: (a, b) => (a * 256 + b) / 100 },
    "2F": { key: "fuelLevel", name: "مستوى الوقود", unit: "%", bytes: 1, calc: (a) => (a * 100) / 255 },
    "5E": { key: "fuelRate", name: "معدل الوقود", unit: "لتر/ساعة", bytes: 2, calc: (a, b) => (a * 256 + b) / 20 },
  };

  // مثال: "41 0C 1A F8" => { key:"rpm", value:1726 }
  function parseResponse(text) {
    const hex = String(text).toUpperCase().replace(/[^0-9A-F]/g, " ").trim();
    if (/NO DATA|UNABLE|ERROR|STOPPED|\?/i.test(text)) return null;
    const m = hex.replace(/\s/g, "").match(/41([0-9A-F]{2})([0-9A-F]*)/);
    const pid = m && PIDS[m[1]];
    if (!pid || m[2].length < pid.bytes * 2) return null;
    const b = m[2].match(/../g).map((x) => parseInt(x, 16));
    return { pid: m[1], key: pid.key, value: pid.calc(b[0], b[1]) };
  }

  // تقدير لتر/ساعة من تدفق الهواء: نسبة هواء لوقود 14.7 وكثافة بنزين 745 غ/لتر (تقريبية).
  const rateFromMaf = (maf) => ((maf / 14.7) / 745) * 3600;

  // يجمع القراءات المتتالية ليحسب مسافة الرحلة ووقودها.
  function createSession() {
    let last = null, km = 0, liters = 0, seconds = 0, estimated = false;
    return {
      add(sample) { // sample: { t: ثوانٍ, speed, fuelRate أو maf }
        let rate = sample.fuelRate;
        if (rate == null && sample.maf != null) { rate = rateFromMaf(sample.maf); estimated = true; }
        const cur = { t: sample.t, speed: sample.speed, rate };
        if (last && Number.isFinite(cur.speed) && Number.isFinite(rate)) {
          const dt = cur.t - last.t;
          if (dt > 0 && dt <= 5) { // نتجاهل فجوات الانقطاع بدل تخمينها
            km += (((last.speed + cur.speed) / 2) * dt) / 3600;
            liters += (((last.rate + cur.rate) / 2) * dt) / 3600;
            seconds += dt;
          }
        }
        if (Number.isFinite(cur.speed) && Number.isFinite(rate)) last = cur;
        return rate;
      },
      result: () => ({ km, liters, minutes: seconds / 60, lPer100: km > 0 ? (liters / km) * 100 : null, estimated, source: "obd" }),
    };
  }

  /* مصدر محاكاة: يعطي ردودًا وهمية بصيغة ELM327.
     أي ناقل حقيقي مستقبلًا يحتاج الدوال نفسها: connect و request و disconnect. */
  function createSimulator() {
    let t = 0;
    const hex = (n, bytes) => Math.round(n).toString(16).toUpperCase().padStart(bytes * 2, "0");
    return {
      simulated: true,
      connect: async () => true,
      disconnect: async () => {},
      async request(cmd) {
        const pid = cmd.slice(2);
        if (pid === "0D") t++;
        const speed = Math.max(0, 60 + 40 * Math.sin(t / 12));
        const v = { "0D": hex(speed, 1), "0C": hex((800 + speed * 17) * 4, 2), "10": hex((3 + speed * 0.13) * 100, 2), "05": hex(130, 1) }[pid];
        return v ? "41 " + pid + " " + v.match(/../g).join(" ") : "NO DATA";
      },
    };
  }

  FG.obd = { PIDS, parseResponse, rateFromMaf, createSession, createSimulator };
  if (typeof module !== "undefined") module.exports = FG;
})(typeof window !== "undefined" ? window : globalThis);
