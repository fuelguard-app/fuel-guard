/* insights.js — حسابات العرض الجديدة: مؤشر الوقود، التوزيع اليومي، المقارنات، الطرق، والصيانة.
   معادلات الاستهلاك الأساسية ليست هنا، بل في analysis.js ولم تتغير. */
(function (root) {
  "use strict";
  const FG = (root.FG = root.FG || {});
  const A = FG.analysis, U = FG.utils;
  const DAY = 86400000;
  const time = (s) => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  const addDays = (s, n) => new Date(time(s) + n * DAY).toISOString().slice(0, 10); // حساب بالتقويم فقط، فلا يتأثر بالمنطقة الزمنية
  const daysBetween = (a, b) => Math.round((time(b) - time(a)) / DAY);
  function addMonths(s, n) {
    const [y, m, d] = s.split("-").map(Number), last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
    return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
  }
  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);

  // أعلى قراءة عداد معروفة من أي سجل
  function currentOdo(data) {
    const all = data.fills.map((f) => ({ value: f.odometer, date: f.date }))
      .concat(data.maintenance.map((m) => ({ value: m.odometer, date: m.date })), data.trips.filter((t) => t.endOdo).map((t) => ({ value: t.endOdo, date: t.date })), data.settings.odo ? [data.settings.odo] : []);
    return all.reduce((best, x) => (!best || x.value > best.value ? x : best), null);
  }

  /* مستوى الوقود التقديري: آخر خزان كامل + التعبئات الجزئية بعده − ما استُهلك حسب متوسطك المقاس.
     لا نقرأ حساس السيارة، ولا نعرض رقمًا إذا نقصت المعلومات. */
  function fuelLevel(data, kmpl) {
    const i = data.fills.map((f) => f.full).lastIndexOf(true);
    if (i < 0) return { known: false, reason: "يحتاج إلى تعبئة كاملة واحدة على الأقل." };
    if (!kmpl) return { known: false, reason: "يظهر بعد قياس متوسط استهلاكك." };
    const after = data.fills.slice(i + 1);
    if (after.some((f) => f.missed)) return { known: false, reason: "توجد تعبئة منسية. املأ الخزان ليعود التقدير." };
    const full = data.fills[i], odo = currentOdo(data), tank = data.settings.tankLiters;
    const raw = tank + sum(after, (f) => f.liters) - (odo.value - full.odometer) / kmpl;
    if (raw < 0) return { known: false, reason: "العداد تجاوز مدى الخزان. سجّل تعبئتك الأخيرة." };
    const liters = Math.min(tank, raw);
    return { known: true, liters, percent: (liters / tank) * 100, range: liters * kmpl, odo };
  }

  /* توزيع يومي: نقسم لترات كل فترة مقاسة على أيامها بالتساوي.
     هذا متوسط لليوم، وليس قياسًا منفصلًا لكل يوم. اليوم الذي لا تغطيه فترة مقاسة قيمته null. */
  function daily(segments, from, to) {
    const out = [], ok = segments.filter((s) => s.status !== "suspect");
    for (let d = from; d <= to; d = addDays(d, 1)) out.push({ date: d, liters: null, km: null, cost: null });
    const at = new Map(out.map((x) => [x.date, x]));
    ok.forEach((s) => {
      const n = Math.max(1, daysBetween(s.fromDate, s.date));
      for (let i = 0; i < n; i++) {
        const x = at.get(addDays(s.date, -i));
        if (x) { x.liters += s.liters / n; x.km += s.km / n; x.cost += s.cost / n; }
      }
    });
    return out;
  }

  const within = (list, r) => list.filter((x) => x.date >= r.from && x.date <= r.to);
  // ملخص فترة: الاستهلاك من الفترات المقاسة التي انتهت داخلها، والمصروف من تعبئاتها
  function periodStats(data, segments, r) {
    const f = within(data.fills, r), t = A.totals(within(segments, r));
    return { kmpl: t.kmpl, costKm: t.costKm, km: t.km, spent: sum(f, (x) => x.liters * x.price), liters: sum(f, (x) => x.liters), fills: f.length, service: sum(within(data.maintenance, r), (m) => m.cost || 0) };
  }
  const monthRange = (m) => ({ from: m + "-01", to: addDays(addMonths(m + "-01", 1), -1) });
  function compare(data, segments, a, b) {
    const x = periodStats(data, segments, a), y = periodStats(data, segments, b);
    // better: هل الزيادة جيدة؟ null تعني محايد
    return [["كفاءة الاستهلاك", "kmpl", true], ["تكلفة الكيلومتر", "costKm", false], ["المصروف على البنزين", "spent", null], ["المسافة المقاسة", "km", null], ["اللترات", "liters", null], ["مصروف الصيانة", "service", null]]
      .map(([name, key, up]) => {
        const change = x[key] != null && y[key] ? x[key] / y[key] - 1 : null;
        return { name, key, a: x[key], b: y[key], change, tone: change == null || up == null || Math.abs(change) < 0.03 ? "flat" : change > 0 === up ? "good" : "bad" };
      });
  }

  // تجميع الرحلات حسب الوجهة أو الخط أو المدينة. الرحلات بلا اسم تُجمع وحدها.
  function groupTrips(trips, by, kmpl, fills) {
    const name = { route: (t) => (t.from && t.to ? t.from + " ← " + t.to : ""), road: (t) => t.road, city: (t) => t.to || t.from }[by];
    const map = new Map();
    trips.forEach((t) => {
      const k = name(t) || "غير محدد", c = A.tripCost(t, kmpl, fills);
      const g = map.get(k) || { name: k, n: 0, km: 0, cost: 0, liters: 0, unknown: 0, measured: 0 };
      g.n++; g.km += t.km; if (c.cost == null) g.unknown++; else { g.cost += c.cost; g.liters += c.liters; } if (c.measured) g.measured++;
      map.set(k, g);
    });
    return [...map.values()].sort((a, b) => (a.name === "غير محدد") - (b.name === "غير محدد") || b.km - a.km);
  }

  const TYPES = {
    oil: ["زيت المحرك", "oil"], oilFilter: ["فلتر الزيت", "filter"], airFilter: ["فلتر هواء المحرك", "filter"], cabinFilter: ["فلتر المكيف", "filter"],
    tireRotate: ["تدوير الإطارات", "tire"], tirePressure: ["ضغط الإطارات", "tire"], tires: ["تغيير الإطارات", "tire"], brakes: ["الفرامل", "brake"],
    sparkPlugs: ["البواجي", "spark"], brakeFluid: ["زيت الفرامل", "oil"], coolant: ["سائل التبريد", "oil"], battery: ["البطارية", "battery"], other: ["أخرى", "wrench"],
  };
  const CORE = ["oil", "oilFilter", "airFilter", "cabinFilter", "tireRotate", "tirePressure", "tires", "battery", "brakes"];

  /* حالة كل بند من آخر سجل له. لا موعد إلا إذا حددته أنت من دليل السيارة. */
  function maintenance(data, today) {
    const odo = currentOdo(data), latest = {};
    // بنود «أخرى» تُميَّز بملاحظتها، فلكل عمل موعده المستقل
    const keyOf = (m) => (m.type === "other" ? "other:" + m.note.trim() : m.type);
    data.maintenance.forEach((m) => { const k = keyOf(m), p = latest[k]; if (!p || m.odometer > p.odometer || (m.odometer === p.odometer && m.date > p.date)) latest[k] = m; });
    Object.keys(latest).forEach((k) => { const m = latest[k]; if (m.type === "other" && !m.nextKm && !m.nextMonths) delete latest[k]; }); // بلا موعد: يكفي وجوده في السجل
    const rank = { overdue: 0, soon: 1, ok: 2, noplan: 3, none: 4 };
    return [...new Set([...CORE, ...Object.keys(latest)])].map((key) => {
      const m = latest[key], type = m ? m.type : key;
      if (!m) return { type, state: "none" };
      const dueOdo = m.nextKm ? m.odometer + m.nextKm : null, dueDate = m.nextMonths ? addMonths(m.date, m.nextMonths) : null;
      const kmLeft = dueOdo ? dueOdo - odo.value : null, daysLeft = dueDate ? daysBetween(today, dueDate) : null;
      const used = Math.max(dueOdo ? (odo.value - m.odometer) / m.nextKm : 0, dueDate ? daysBetween(m.date, today) / Math.max(1, daysBetween(m.date, dueDate)) : 0);
      const state = !dueOdo && !dueDate ? "noplan" : (kmLeft != null && kmLeft <= 0) || (daysLeft != null && daysLeft <= 0) ? "overdue"
        : (kmLeft != null && kmLeft <= Math.min(1000, m.nextKm * 0.15)) || (daysLeft != null && daysLeft <= Math.min(14, m.nextMonths * 5)) ? "soon" : "ok";
      return { type, state, last: m, dueOdo, dueDate, kmLeft, daysLeft, used: Math.min(1, Math.max(0, used)) };
    }).sort((a, b) => rank[a.state] - rank[b.state]);
  }

  // مصروف الصيانة لكل بند، من الأعلى إلى الأقل. السجل بلا تكلفة يُعدّ ولا يُفترض له مبلغ.
  function serviceCosts(list) {
    const map = new Map();
    list.forEach((m) => { const g = map.get(m.type) || { type: m.type, n: 0, cost: 0, unknown: 0 }; g.n++; if (m.cost) g.cost += m.cost; else g.unknown++; map.set(m.type, g); });
    return { total: sum(list, (m) => m.cost || 0), unknown: list.filter((m) => !m.cost).length, items: [...map.values()].sort((a, b) => b.cost - a.cost) };
  }
  // تكلفة الرحلات مفصولة: من قراءة شاشة السيارة، وتقديرية من متوسطك العام
  function tripCosts(trips, kmpl, fills) {
    const out = { measured: { n: 0, cost: 0 }, estimated: { n: 0, cost: 0 }, unknown: 0 };
    trips.forEach((t) => { const c = A.tripCost(t, kmpl, fills); if (c.cost == null) { out.unknown++; return; } const g = c.measured ? out.measured : out.estimated; g.n++; g.cost += c.cost; });
    return out;
  }
  // آخر الفترات المقاسة الصالحة، والأحدث أولًا
  const lastPeriods = (segments, n = 3) => segments.filter((s) => s.status !== "suspect").slice(-n).reverse();

  FG.insights = { serviceCosts, tripCosts, lastPeriods, currentOdo, fuelLevel, daily, periodStats, compare, monthRange, groupTrips, maintenance, TYPES, addDays, addMonths, daysBetween, within };
  if (typeof module !== "undefined") module.exports = FG;
})(typeof window !== "undefined" ? window : globalThis);
