/* analysis.js — عقل النظام: كل المعادلات هنا، ولا يلمس الشاشة إطلاقًا، لذلك يسهل اختباره.
   الفكرة الأساسية "من ممتلئ إلى ممتلئ":
   عند ملء الخزان مرتين، ما أضفته في المرة الثانية (وأي تعبئات جزئية بينهما) = ما حرقته السيارة فعلًا. */
(function (root) {
  "use strict";
  const FG = (root.FG = root.FG || {});
  const U = FG.utils;

  const RULES = {
    minKmpl: 3, maxKmpl: 30,   // خارج هذا النطاق: الأرجح خطأ إدخال
    shortKm: 100,              // فترة أقصر من هذا لا تكفي للحكم
    baselineMin: 3, baselineMax: 8,
    anomaly: 0.1,              // 10% أقل فرق نعتبره غير طبيعي
    trend: 0.05,
  };
  // تقدير EPA الأمريكي المدمج: 29 ميل/جالون للمحرك العادي و26 للتيربو (1 mpg = 0.425144 كم/لتر)
  const REFERENCE = { na: 29 * 0.425144, turbo: 26 * 0.425144 };

  const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
  const median = (a) => {
    const s = [...a].sort((x, y) => x - y), m = s.length >> 1;
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  };

  function buildSegments(fills) {
    const sorted = [...fills].sort((a, b) => a.odometer - b.odometer);
    const segments = [];
    let start = null, parts = [];
    for (const f of sorted) {
      if (f.missed) { start = null; parts = []; } // تعبئة منسية: لا نعرف الكمية، فنقطع الحساب
      if (start) {
        parts.push(f);
        if (f.full) {
          const km = f.odometer - start.odometer;
          const liters = sum(parts, (x) => x.liters);
          const cost = sum(parts, (x) => x.liters * x.price);
          if (km > 0) segments.push({
            id: f.id, fromDate: start.date, date: f.date, fromOdo: start.odometer, toOdo: f.odometer,
            km, liters, cost, fillsCount: parts.length,
            kmpl: km / liters, l100: (liters / km) * 100, costKm: cost / km,
          });
        }
      }
      if (f.full) { start = f; parts = []; }
    }
    return judge(segments);
  }

  /* الحكم على كل فترة بمقارنتها بوسيط فتراتك السابقة.
     الوسيط لا يتأثر بقيمة شاذة واحدة، بعكس المتوسط. */
  function judge(segments) {
    const history = [];
    for (const s of segments) {
      s.status = "learning"; s.baseline = null; s.change = null;
      if (s.kmpl < RULES.minKmpl || s.kmpl > RULES.maxKmpl) { s.status = "suspect"; continue; }
      if (s.km < RULES.shortKm) { s.status = "short"; continue; }
      const base = history.slice(-RULES.baselineMax);
      if (base.length >= RULES.baselineMin) {
        const med = median(base);
        const spread = (1.4826 * median(base.map((x) => Math.abs(x - med)))) / med;
        const limit = Math.max(RULES.anomaly, 3 * spread);
        s.baseline = med; s.limit = limit; s.change = (s.kmpl - med) / med;
        s.status = s.change <= -limit ? "low" : s.change >= limit ? "high" : "normal";
      }
      history.push(s.kmpl);
    }
    return segments;
  }

  const usable = (segments) => segments.filter((s) => s.status !== "suspect");
  const reliable = (segments) => usable(segments).filter((s) => s.status !== "short");

  function totals(segments) {
    const u = usable(segments);
    const km = sum(u, (s) => s.km), liters = sum(u, (s) => s.liters), cost = sum(u, (s) => s.cost);
    return {
      n: u.length, excluded: segments.length - u.length, km, liters, cost,
      kmpl: liters ? km / liters : null, l100: km ? (liters / km) * 100 : null,
      costKm: km ? cost / km : null, cost100: km ? (cost / km) * 100 : null,
    };
  }

  function summary(data) {
    const segments = buildSegments(data.fills);
    const f = data.fills;
    return Object.assign(totals(segments), {
      segments, count: f.length, spent: sum(f, (x) => x.liters * x.price), bought: sum(f, (x) => x.liters),
      distance: f.length > 1 ? f[f.length - 1].odometer - f[0].odometer : 0,
      last: segments[segments.length - 1] || null, trend: trend(segments),
    });
  }

  // اتجاه تدريجي: آخر 3 فترات مقابل ما قبلها. يكشف التدهور البطيء.
  function trend(segments) {
    const r = reliable(segments);
    if (r.length < 6) return null;
    const recent = totals(r.slice(-3)), before = totals(r.slice(0, -3).slice(-8));
    const change = (recent.kmpl - before.kmpl) / before.kmpl;
    return {
      recent, before, change, direction: change <= -RULES.trend ? "down" : change >= RULES.trend ? "up" : "flat",
      priceChange: recent.cost / recent.liters / (before.cost / before.liters) - 1,
    };
  }

  // المقارنة الأصلية (آخر فترة بالتي قبلها، بحد 3%) + المقارنة الأدق بخط الأساس.
  function analysisText(segments) {
    const u = usable(segments);
    if (!segments.length) return "نحتاج إلى تسجيل تعبئتين كاملتين على الأقل لحساب أول قياس.";
    const lastRaw = segments[segments.length - 1];
    if (lastRaw.status === "suspect")
      return "نتيجة آخر فترة (" + U.fmt(lastRaw.kmpl, 1) + " كم/لتر) غير منطقية، والأرجح أن هناك خطأ في العداد أو اللترات أو تعبئة منسية. راجع السجل.";
    if (u.length < 2) return "أول قياس لك هو " + U.fmt(u[0].kmpl, 2) + " كم/لتر. نحتاج فترة ثانية للمقارنة.";
    const last = u[u.length - 1], prev = u[u.length - 2];
    const change = ((last.kmpl - prev.kmpl) / prev.kmpl) * 100, pct = U.fmt(Math.abs(change), 1) + "%";
    let t = change > 3 ? "تحسن الاستهلاك بنسبة " + pct + " مقارنة بالفترة السابقة."
      : change < -3 ? "انخفضت كفاءة الوقود بنسبة " + pct + " مقارنة بالفترة السابقة. راجع ظروف القيادة والصيانة."
      : "استهلاك الوقود مستقر تقريبًا مقارنة بالفترة السابقة.";
    if (last.status === "short") t += " لكن آخر فترة أقصر من " + RULES.shortKm + " كم، فلا تعتمد عليها.";
    else if (last.status === "low") t += " وهذا أقل من معدلك المعتاد (" + U.fmt(last.baseline, 1) + " كم/لتر) بشكل غير طبيعي.";
    else if (last.status === "high") t += " وهذا أعلى من معدلك المعتاد (" + U.fmt(last.baseline, 1) + " كم/لتر) بشكل ملحوظ.";
    else if (last.status === "normal") t += " والنتيجة ضمن معدلك المعتاد.";
    else t += " الفروق الصغيرة قد تنتج من طريقة التعبئة فقط، وسيصبح الحكم أدق بعد 4 فترات.";
    return t;
  }

  function monthly(data, segments) {
    const map = {};
    const get = (d) => (map[d.slice(0, 7)] = map[d.slice(0, 7)] || { month: d.slice(0, 7), spent: 0, liters: 0, fills: 0, segs: [] });
    data.fills.forEach((f) => { const m = get(f.date); m.spent += f.liters * f.price; m.liters += f.liters; m.fills++; });
    segments.forEach((s) => get(s.date).segs.push(s));
    return Object.values(map).sort((a, b) => (a.month < b.month ? -1 : 1)).map((m) => {
      const t = totals(m.segs);
      return { month: m.month, spent: m.spent, liters: m.liters, fills: m.fills, kmpl: t.kmpl, costKm: t.costKm, km: t.km };
    });
  }

  // سعر اللتر الساري وقت الرحلة: آخر تعبئة قبلها، وإلا أول تعبئة بعدها.
  function priceAt(fills, date) {
    const before = fills.filter((f) => f.date <= date);
    const f = before[before.length - 1] || fills[0];
    return f ? f.price : null;
  }

  function tripCost(trip, avgKmpl, fills) {
    const measured = trip.lPer100 > 0;
    const liters = measured ? (trip.km * trip.lPer100) / 100 : avgKmpl ? trip.km / avgKmpl : null;
    const price = priceAt(fills, trip.date);
    return { liters, cost: liters && price ? liters * price : null, measured, speed: trip.minutes ? trip.km / (trip.minutes / 60) : null };
  }

  function tripStats(trips) {
    const total = sum(trips, (t) => t.km);
    return ["city", "highway", "mixed"].map((type) => {
      const list = trips.filter((t) => t.type === type);
      const timed = list.filter((t) => t.minutes), read = list.filter((t) => t.lPer100);
      const km = sum(list, (t) => t.km), readKm = sum(read, (t) => t.km);
      return {
        type, n: list.length, km, share: total ? km / total : 0,
        speed: timed.length ? sum(timed, (t) => t.km) / (sum(timed, (t) => t.minutes) / 60) : null,
        l100: readKm ? sum(read, (t) => t.km * t.lPer100) / readKm : null, readN: read.length,
      };
    });
  }

  /* قياس أثر تجربة (مثل ضبط ضغط الإطارات): نقارن ما قبلها بما بعدها.
     لا نعلن فرقًا إلا بوجود 3 فترات في كل جهة وتجاوز التذبذب الطبيعي. */
  function evaluateExperiment(exp, experiments, segments) {
    const others = experiments.filter((e) => e.id !== exp.id).map((e) => e.odometer);
    const lo = Math.max(0, ...others.filter((o) => o < exp.odometer));
    const hi = Math.min(Infinity, ...others.filter((o) => o > exp.odometer));
    const r = reliable(segments);
    const before = r.filter((s) => s.toOdo <= exp.odometer && s.fromOdo >= lo).slice(-8);
    const after = r.filter((s) => s.fromOdo >= exp.odometer && s.toOdo <= hi);
    const res = { nBefore: before.length, nAfter: after.length, ready: before.length >= 3 && after.length >= 3 };
    if (!res.ready) return res;
    const b = totals(before), a = totals(after);
    const variance = (list) => {
      const m = sum(list, (s) => s.kmpl) / list.length;
      return sum(list, (s) => (s.kmpl - m) ** 2) / (list.length - 1) / list.length;
    };
    const change = (a.kmpl - b.kmpl) / b.kmpl;
    const noise = Math.max(RULES.trend, (3 * Math.sqrt(variance(before) + variance(after))) / b.kmpl);
    return Object.assign(res, {
      before: b.kmpl, after: a.kmpl, change, noise,
      verdict: Math.abs(change) < noise ? "unclear" : change > 0 ? "better" : "worse",
      litersDiff: a.km / b.kmpl - a.liters,
    });
  }

  // كل توصية تذكر: لماذا ظهرت، ماذا تفعل، وكيف تقيس أثرها. لا وعود بأرقام توفير.
  function recommendations(data) {
    const s = summary(data), out = [];
    const add = (level, basis, title, why, action, measure) => out.push({ level, basis, title, why, action, measure });
    const mine = "من بياناتك", general = "إرشاد عام";
    const suspects = s.segments.filter((x) => x.status === "suspect");
    const partial = data.fills.filter((f) => !f.full).length;

    if (suspects.length) add("warning", mine, "راجع قراءات غير منطقية",
      "فترات نتيجتها خارج المعقول، عددها: " + suspects.length + ". آخرها بتاريخ " + suspects[suspects.length - 1].date + ".",
      "افتح سجل التعبئات وعدّل العداد أو اللترات، أو علّم «نسيت تسجيل تعبئة قبلها».", "ستختفي هذه الملاحظة بعد التصحيح.");
    if (!s.n) add("info", mine, "ابدأ بقياس صحيح", "لا يوجد قياس مكتمل بعد، وبدونه لا يمكن معرفة استهلاكك.",
      "املأ الخزان حتى يفصل المسدس أول مرة، وسجّل العداد. كرر ذلك في التعبئة التالية.", "سيظهر أول قياس بعد ثاني تعبئة كاملة.");
    if (data.fills.length >= 4 && partial / data.fills.length > 0.5) add("info", mine, "زد التعبئات الكاملة",
      "عدد التعبئات الجزئية " + partial + " من أصل " + data.fills.length + ".",
      "املأ الخزان كاملًا مرة كل أسبوعين على الأقل.", "ستحصل على قياسات أكثر، ويُكتشف الخلل أسرع.");
    if (s.last && s.last.status === "low") add("serious", mine, "انخفاض غير طبيعي في آخر فترة",
      "سجلت " + U.fmt(s.last.kmpl, 1) + " كم/لتر، ومعدلك المعتاد " + U.fmt(s.last.baseline, 1) + ".",
      "تأكد من صحة الإدخال أولًا. ثم افحص ضغط الإطارات ولمبة المحرك، وتذكّر هل زاد الزحام أو استخدام المكيف أو الحمولة.",
      "إذا استمر الانخفاض في الفترتين القادمتين فافحص السيارة لدى مختص.");
    if (s.trend && s.trend.direction === "down") add("serious", mine, "تراجع تدريجي في الكفاءة",
      "آخر 3 فترات: " + U.fmt(s.trend.recent.kmpl, 1) + " كم/لتر، وقبلها " + U.fmt(s.trend.before.kmpl, 1) + ".",
      "راجع مواعيد الصيانة في دليل السيارة: فلتر الهواء والزيت والبواجي، وافحص الإطارات والفرامل.",
      "سجّل الصيانة كتجربة في هذه الصفحة لمعرفة أثرها.");
    if (s.trend && s.trend.priceChange > 0.03) add("info", mine, "جزء من ارتفاع التكلفة سببه السعر",
      "متوسط سعر اللتر ارتفع " + U.fmt(s.trend.priceChange * 100, 1) + "% في آخر 3 فترات.",
      "استخدم كم/لتر للحكم على السيارة، وليس مبلغ الفاتورة وحده.", "قارن رسم الاستهلاك برسم تكلفة الكيلومتر في التقارير.");

    const [city, highway] = tripStats(data.trips);
    if (data.trips.length >= 3 && city.share > 0.5) add("info", mine, "معظم رحلاتك داخل المدينة",
      "رحلات المدينة تمثل " + U.fmt(city.share * 100) + "% من الكيلومترات المسجلة.",
      "اجمع المشاوير القصيرة في رحلة واحدة، وتجنب ساعات الذروة إن أمكن.", "قارن متوسط الفترات قبل التغيير وبعده.");
    if (city.speed && city.speed < 20) add("info", mine, "سرعتك داخل المدينة منخفضة",
      "المتوسط " + U.fmt(city.speed) + " كم/س، وغالبًا يعني زحامًا أو توقفًا طويلًا.",
      "أطفئ المحرك عند الانتظار الطويل وأنت متوقف في مكان آمن، وليس في حركة المرور.",
      "تقدّر وزارة الطاقة الأمريكية حرق التوقف بنحو 0.9 إلى 1.9 لتر في الساعة، حسب المحرك والمكيف.");
    if (highway.speed && highway.speed > 115) add("info", mine, "سرعتك على الطرق السريعة مرتفعة",
      "المتوسط " + U.fmt(highway.speed) + " كم/س، ومقاومة الهواء تزداد كثيرًا مع السرعة.",
      "جرّب سرعة أقل وثابتة ضمن حدود الطريق.", "سجّل قراءة كمبيوتر السيارة (لتر/100كم) لرحلتين على الطريق نفسه وقارن.");
    const ref = REFERENCE[data.settings.engine];
    if (ref && s.n >= 3 && s.kmpl < ref * 0.8) add("warning", mine, "استهلاكك أبعد من المرجع",
      "متوسطك " + U.fmt(s.kmpl, 1) + " كم/لتر، وتقدير EPA الأمريكي المدمج " + U.fmt(ref, 1) + ".",
      "هذا المرجع اختبار معياري وليس وعدًا؛ الزحام والحرارة يخفضان الرقم. ابدأ بفحص الإطارات والصيانة الدورية.", "تابع معدلك أنت، فهو المقارنة الأهم.");

    add("general", general, "افحص ضغط الإطارات شهريًا", "تذكر fueleconomy.gov أن كل 1 psi نقص في الإطارات الأربعة قد يخفض الكفاءة بنحو 0.2%.",
      "اضبط الضغط والإطارات باردة حسب ملصق باب السائق، وليس الرقم المكتوب على الإطار.", "سجّل «ضبط الإطارات» كتجربة، ثم انتظر 3 فترات.");
    add("general", general, "قُد بنعومة", "التسارع والفرملة الشديدة يرفعان الاستهلاك، خصوصًا في الزحام.",
      "اترك مسافة أمامك وارفع قدمك مبكرًا قبل الإشارة.", "سجّلها كتجربة. قد يظهر أثر واضح أو لا يظهر، والقياس هو الحكم.");
    add("general", general, "التزم بنوع البنزين المذكور في الدليل", "رقم أوكتان أعلى من المطلوب لا يعني تلقائيًا استهلاكًا أقل.",
      "راجع غطاء الخزان أو دليل المالك قبل دفع سعر أعلى.", "إن أردت المقارنة فغيّر النوع وحده، وسجّله كتجربة.");
    return out;
  }

  /* التحقق من تعبئة قبل حفظها. errors تمنع الحفظ، وwarnings تطلب التأكيد فقط. */
  function validateFill(f, fills, settings, today) {
    const errors = [], warnings = [];
    if (!U.isDate(f.date)) errors.push("اختر تاريخًا صحيحًا.");
    else if (f.date > (today || U.localDate())) errors.push("تاريخ التعبئة في المستقبل.");
    if (!(f.odometer > 0)) errors.push("أدخل قراءة عداد صحيحة.");
    if (!(f.liters > 0)) errors.push("أدخل كمية بنزين صحيحة.");
    if (!(f.price > 0)) errors.push("أدخل سعر لتر صحيحًا.");
    if (errors.length) return { errors, warnings };
    const others = fills.filter((x) => x.id !== f.id);
    if (others.some((x) => x.odometer === f.odometer)) errors.push("قراءة العداد مسجلة مسبقًا.");
    const prev = others.filter((x) => x.odometer < f.odometer).pop();
    const next = others.find((x) => x.odometer > f.odometer);
    if (prev && prev.date > f.date) errors.push("العداد أكبر من قراءة " + prev.date + " لكن التاريخ أقدم منها. راجع التاريخ أو العداد.");
    if (next && next.date < f.date) errors.push("قراءة العداد يجب أن تكون أكبر من القراءة السابقة (" + U.fmt(next.odometer) + " بتاريخ " + next.date + ").");
    if (f.liters > settings.tankLiters * 1.05) warnings.push("الكمية أكبر من سعة الخزان المسجلة (" + settings.tankLiters + " لتر).");
    if (f.price > 20) warnings.push("سعر اللتر يبدو مرتفعًا جدًا: " + f.price + ".");
    if (prev && !f.missed && f.odometer - prev.odometer > 1500) warnings.push("المسافة منذ آخر تعبئة " + U.fmt(f.odometer - prev.odometer) + " كم. هل نسيت تسجيل تعبئة؟");
    return { errors, warnings };
  }

  FG.analysis = {
    RULES, REFERENCE, buildSegments, totals, summary, trend, analysisText, monthly, priceAt,
    tripCost, tripStats, evaluateExperiment, recommendations, validateFill,
  };
  if (typeof module !== "undefined") module.exports = FG;
})(typeof window !== "undefined" ? window : globalThis);
