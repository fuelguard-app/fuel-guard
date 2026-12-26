/* app.js — يربط الشاشة بالحسابات والحفظ.
   الدورة دائمًا واحدة: المستخدم يغيّر شيئًا ← commit() تحفظه ← render() تعيد رسم الشاشة. */
(function () {
  "use strict";
  const { utils: U, storage: S, analysis: A, charts: C, obd: O, cloud, pdf, insights: I, car: CAR, gauges: G, xlsx } = window.FG;
  const $ = (id) => document.getElementById(id);
  const val = (id) => $(id).value.trim();
  const num = (id) => U.parseNum($(id).value);
  const optNum = (id) => (val(id) === "" ? null : num(id));

  /* مكانان للحفظ حسب النسخة:
     - الموقع على claude.ai (data-host="claude"): قاعدة بيانات سحابية خاصة بحسابك.
     - أي استضافة أخرى أو ملف محلي: ذاكرة المتصفح. */
  const hosted = document.documentElement.dataset.host === "claude";
  const backend = { getItem: (k) => window.localStorage.getItem(k), setItem: (k, v) => window.localStorage.setItem(k, v) };
  const local = S.create(backend);
  const localStore = {
    save: async (prev, next, force) => local.save(next, force),
    listBackups: async () => local.readBackups().map((b) => ({ id: b.time, time: b.time, fills: b.data.fills.length, trips: b.data.trips.length })),
    getBackup: async (id) => { const b = local.readBackups().find((x) => x.time === id); return b ? S.normalize(b.data).data : null; },
  };
  const loadingStore = { save: async () => ({ ok: false, error: "لم يكتمل تحميل سجلاتك بعد." }), listBackups: async () => [], getBackup: async () => null };
  let store = hosted ? loadingStore : localStore;
  let phase = hosted ? "loading" : "ready"; // loading ← ready، أو blocked إذا تعذر الوصول
  let stale = false; // نعرض نسخة لم تؤكدها السحابة بعد
  let downloads = null;
  const loaded = hosted ? { data: S.defaults() } : local.load();
  let data = loaded.data;
  let notice = loaded.notice ? { text: loaded.notice, error: loaded.error } : null;
  let realData = null; // تحمل بياناتك الحقيقية أثناء عرض البيانات التوضيحية
  let editFill = null, editTrip = null, editServ = null, tab = "home", saving = false, setDirty = false;

  const STATUS = { learning: "يتعلم", short: "فترة قصيرة", suspect: "راجع الإدخال", low: "أقل من المعتاد", high: "أعلى من المعتاد", normal: "طبيعي" };
  // بلغة الاستهلاك نفسه: كفاءة أقل تعني بنزينًا أكثر
  const USE = { learning: "يتعلم معدلك", short: "فترة قصيرة", suspect: "راجع الإدخال", low: "مرتفع", high: "منخفض", normal: "طبيعي" };
  const TYPES = { city: "مدينة", highway: "طريق سريع", mixed: "مختلط" };
  const DUE = { overdue: "حان الموعد", soon: "اقترب الموعد", ok: "ضمن الموعد", noplan: "بلا موعد", none: "غير مسجل" };
  const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];
  const monthName = (m) => MONTHS[+m.slice(5) - 1] + " " + m.slice(0, 4);
  const servName = (t) => I.TYPES[t][0];
  const itemName = (x) => (x.type === "other" && x.last && x.last.note) || servName(x.type);
  const ui = { view: "front", chartView: "period", chartMetric: "kmpl", groupBy: "route", saveMetric: "spent" }; // اختيارات العرض فقط، ولا تُحفظ مع بياناتك
  const cur = () => data.settings.currency;
  const money = (n, d = 2) => (n == null ? "—" : U.fmt(n, d) + " " + cur());

  // ينشئ عنصر HTML بأمان: النصوص تُعرض كنص فقط ولا تُنفذ ككود.
  function h(tag, props, ...kids) {
    const n = document.createElement(tag);
    Object.entries(props || {}).forEach(([k, v]) => (k.startsWith("on") ? n.addEventListener(k.slice(2), v) : k === "class" ? (n.className = v) : n.setAttribute(k, v)));
    kids.flat().forEach((k) => k != null && n.append(typeof k === "string" ? U.bidi(k) : k));
    return n;
  }
  function icon(name) {
    const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), u = document.createElementNS(NS, "use");
    s.setAttribute("class", "ic"); s.setAttribute("aria-hidden", "true"); u.setAttribute("href", "#i-" + name); s.append(u); return s;
  }
  const meter = (share) => { const i = h("i"); i.style.width = Math.max(1.5, Math.min(100, share * 100)) + "%"; return h("div", { class: "meter", "aria-hidden": "true" }, i); };
  const option = (v, t) => h("option", { value: v }, t);
  const fill = (id, ...kids) => $(id).replaceChildren(...kids.flat());
  const badge = (s) => h("span", { class: "badge " + s }, STATUS[s]);
  const row = (cells) => h("tr", {}, cells.map((c) => h("td", {}, c)));
  // على الجوال يتحول كل صف إلى بطاقة، فنكتب اسم العمود بجانب كل قيمة
  function labelCells(id) {
    const heads = [...$(id).closest("table").querySelectorAll("th")].map((t) => t.textContent);
    $(id).querySelectorAll("tr").forEach((tr) => [...tr.children].forEach((td, i) => { if (!td.colSpan || td.colSpan === 1) td.dataset.label = heads[i]; }));
  }
  const emptyRow = (cols, text) => h("tr", {}, h("td", { class: "empty", colspan: cols }, text));
  const stat = (label, value, sub) => h("div", { class: "stat" }, label, h("strong", {}, value), sub ? h("small", {}, sub) : null);
  const btn = (text, fn, cls, aria) => h("button", { type: "button", class: "small " + (cls || "ghost"), onclick: fn, ...(aria ? { "aria-label": aria } : {}) }, text);

  let toastTimer;
  function toast(text, undo) {
    fill("toast", h("span", {}, text), undo ? h("button", { type: "button", onclick: () => { $("toast").hidden = true; undo(); } }, "تراجع") : []);
    $("toast").hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => ($("toast").hidden = true), undo ? 8000 : 3500);
  }

  const hideToast = () => { clearTimeout(toastTimer); $("toast").hidden = true; };

  // نافذة تأكيد داخل الصفحة (بديل confirm الذي لا يعمل في كل مكان)
  // ترجع true للموافقة، و"alt" للخيار الثاني إن وجد، وfalse للإلغاء
  function ask(text, okLabel, danger, altLabel) {
    return new Promise((resolve) => {
      const d = $("ask");
      const yes = h("button", { type: "button", class: danger ? "danger" : "" }, okLabel), no = h("button", { type: "button", class: "ghost" }, "إلغاء");
      const alt = altLabel ? h("button", { type: "button", class: "danger", onclick: () => d.close("alt") }, altLabel) : [];
      fill("ask", h("p", {}, text), h("div", { class: "row" }, yes, alt, no));
      yes.onclick = () => d.close("yes"); no.onclick = () => d.close("no");
      d.onclose = () => resolve(d.returnValue === "yes" || (d.returnValue === "alt" && "alt"));
      d.returnValue = "no"; d.showModal(); no.focus();
    });
  }

  /* الحفظ: لا تتغير الشاشة إلا إذا تأكد الحفظ فعلًا.
     التراجع يعكس هذا التغيير وحده، ولا يمس ما أُضيف بعده أو من جهاز آخر. */
  async function commit(change, message, opts = {}) {
    if (saving) { toast("انتظر انتهاء الحفظ الحالي."); return false; }
    const before = data, next = JSON.parse(JSON.stringify(data));
    change(next);
    next.fills.sort((a, b) => a.odometer - b.odometer);
    if (!realData) {
      saving = true; renderSync();
      let r;
      try { r = await store.save(before, next, opts.backup); } catch (e) { r = { ok: false, error: "لم تُحفظ البيانات! حاول مرة أخرى." }; }
      saving = false; renderSync();
      if (!r.ok) { notice = { text: r.error, error: true, save: true }; renderBanners(); toast(r.error); return false; }
      if (notice && notice.save) notice = null;
    }
    data = S.apply(data, S.diff(before, next));
    render(); renderBackups();
    if (message) toast(realData ? message + " (تجربة، لن تُحفظ)" : message, opts.undo && (() => commit((d) => Object.assign(d, S.apply(d, S.diff(next, before))), "تم التراجع")));
    return true;
  }

  // كل حذف يمر من هنا: تأكيد أولًا، ثم زر تراجع بعده
  async function remove(kind, x, what, done) {
    if (!(await ask("حذف " + what + "؟", "حذف", true))) return;
    if (!(await commit((d) => (d[kind] = d[kind].filter((y) => y.id !== x.id)), done, { undo: true }))) return;
    if (editFill === x.id) resetFill(); if (editTrip === x.id) resetTrip(); if (editServ === x.id) resetServ();
  }

  function renderSync() {
    $("sync").textContent = realData ? "عرض توضيحي" : saving ? "جارٍ الحفظ…" : phase === "loading" ? "جارٍ التحميل…" : phase === "blocked" ? "غير متصل" : stale ? "بانتظار التأكيد" : hosted ? "محفوظ في السحابة" : "محفوظ في الجهاز";
    $("sync").dataset.state = saving || stale || phase === "loading" ? "wait" : phase === "blocked" ? "bad" : "ok";
  }

  const TABS = ["home", "dash", "fuel", "analysis", "trips", "maint", "calc", "reports", "advice", "car"];
  function openTab(name, keepScroll) {
    tab = TABS.includes(name) ? name : "home";
    setDirty = false;
    document.querySelectorAll("#tabs button, #more button").forEach((b) => (b.dataset.tab === tab ? b.setAttribute("aria-current", "page") : b.removeAttribute("aria-current")));
    $("moreBtn").classList.toggle("on", ["maint", "analysis", "calc", "reports", "advice", "car"].includes(tab));
    if (location.hash.slice(1) !== tab && !(tab === "home" && !location.hash)) location.hash = tab; // ليعمل زر الرجوع
    render(); renderBackups();
    if (!keepScroll) window.scrollTo(0, 0);
  }

  // ---------- الرسم على الشاشة ----------
  function render() {
    const show = phase === "ready" || !!realData;
    $("loading").hidden = show;
    document.querySelectorAll("main > section").forEach((s) => (s.hidden = !show || s.id !== "tab-" + tab));
    renderBanners(); renderSync();
    if (!show) return;
    const s = A.summary(data);
    $("carLabel").textContent = data.settings.carName + (data.settings.carYear ? " | " + data.settings.carYear : "");
    $("carLabel").hidden = tab === "home"; // الاسم يظهر هناك فوق السيارة
    document.querySelectorAll(".cur").forEach((n) => (n.textContent = cur()));
    const due = I.maintenance(data, U.localDate()).some((x) => x.state === "overdue");
    document.querySelectorAll('#tabs [data-tab="maint"], #moreBtn').forEach((b) => b.classList.toggle("due", due));
    document.querySelectorAll(".seg").forEach((g) => { const k = g.id === "viewBtns" ? "view" : g.id; g.querySelectorAll("[data-v]").forEach((b) => b.setAttribute("aria-pressed", String(ui[k] === b.dataset.v))); });
    ({ maint: renderMaint, home: renderHome, dash: renderDash, fuel: renderFuel, analysis: renderAnalysis, trips: renderTrips, calc: renderCalc, reports: renderReports, advice: renderAdvice, car: renderSettings })[tab](s);
  }

  function renderBanners() {
    const out = [];
    if (realData) out.push(h("div", { class: "banner info demo" }, "بيانات توضيحية وهمية. بياناتك الحقيقية محفوظة كما هي.", btn("إنهاء العرض", endDemo)));
    if (notice) out.push(h("div", { class: "banner" + (notice.error ? "" : " info"), role: "alert" }, notice.text, btn("حسنًا", () => { notice = null; renderBanners(); })));
    const last = data.settings.lastExport;
    if (!realData && data.fills.length >= 3 && (!last || last < U.daysAgo(30)))
      out.push(h("div", { class: "banner info" }, last ? "آخر نسخة احتياطية مضى عليها أكثر من 30 يومًا." : "لم تصدّر نسخة احتياطية بعد.", btn("تصدير الآن", exportJson)));
    fill("banners", out);
  }

  function segmentPoints(segments, key, extra) {
    return segments.filter((s) => s.status !== "suspect").map((s) => ({
      label: s.date.slice(2).replace(/-/g, "/"), full: s.date, value: s[key], flag: s.status === "low" || s.status === "high",
      tip: [U.fmt(s.km) + " كم، " + U.fmt(s.liters, 1) + " لتر", extra(s)],
    }));
  }
  const effChart = (id, segments, avg) => C.draw($(id), {
    type: "line", title: "كفاءة كل فترة بالكيلومتر لكل لتر", unit: "كم/لتر", digits: 2, empty: "يظهر الرسم بعد قياس فترتين على الأقل.",
    points: segmentPoints(segments, "kmpl", (s) => "الحالة: " + STATUS[s.status]), ref: avg ? { name: "المتوسط", value: avg } : null,
  });

  function renderHome(s) {
    const lastFill = data.fills[data.fills.length - 1], measured = s.segments.length;
    renderCar(); renderGauges(s);
    const now = U.localDate(), month = I.within(data.fills, I.monthRange(now.slice(0, 7))), spent = month.reduce((a, f) => a + f.liters * f.price, 0);
    const odo = I.currentOdo(data), level = I.fuelLevel(data, s.kmpl), last = s.last;
    fill("stageName", h("b", {}, data.settings.carName), data.settings.carYear ? h("span", {}, data.settings.carYear) : []);
    $("quickNote").hidden = !!s.kmpl;
    $("quickNote").textContent = lastFill ? "بانتظار تعبئة كاملة ثانية لحساب الاستهلاك." : "بانتظار تسجيل التعبئات.";
    fill("quick",
      stat("متوسط الاستهلاك", s.kmpl ? U.fmt(s.kmpl, 2) + " كم/لتر" : "—", s.l100 ? U.fmt(s.l100, 2) + " لتر/100كم" : null),
      stat("حالة الاستهلاك", last ? USE[last.status] : "—", last && last.change != null ? "الفرق عن معدلك: " + U.fmt(Math.abs(last.change) * 100, 1) + "%" : last ? "آخر فترة: " + U.fmt(last.kmpl, 2) + " كم/لتر" : null),
      stat("آخر قراءة للعداد", odo ? U.fmt(odo.value) + " كم" : "—", odo ? odo.date : null),
      stat("مدى الوقود التقديري", level.known ? U.fmt(level.range) + " كم" : "—", level.known ? "تقدير، وليس قراءة من السيارة" : lastFill ? level.reason : null),
      stat("بنزين هذا الشهر", lastFill ? money(spent) : "—", s.costKm ? "كل كيلومتر: " + money(s.costKm, 3) : null),
      stat("لترات هذا الشهر", lastFill ? U.fmt(month.reduce((a, f) => a + f.liters, 0), 1) + " لتر" : "—", lastFill ? "التعبئات: " + month.length : null),
      stat("المسافة المقطوعة", lastFill ? U.fmt(s.distance) + " كم" : "—", lastFill ? "منذ أول تعبئة مسجلة" : null),
      stat("آخر تعبئة", lastFill ? lastFill.date : "—", lastFill ? U.fmt(lastFill.liters, 1) + " لتر، " + money(lastFill.liters * lastFill.price) : null));
    const high = last && last.status === "low" ? [h("li", { class: "soon" }, icon("analysis"), h("span", {}, h("b", {}, "استهلاك البنزين أعلى من المعتاد"), h("br"), "آخر فترة " + U.fmt(last.kmpl, 1) + " كم/لتر، ومعدلك " + U.fmt(last.baseline, 1) + "."), btn("التفاصيل", () => openTab("analysis")))] : [];
    fill("alerts", high, I.maintenance(data, now).filter((x) => x.state === "overdue" || x.state === "soon").map((x) =>
      h("li", { class: x.state }, icon("bell"), h("span", {}, h("b", {}, itemName(x) + ": " + DUE[x.state]), h("br"), remaining(x)), btn("سجّلها", () => startServ(x), "", "سجّل " + itemName(x)))));
    const full = data.fills.filter((f) => f.full).length;
    const steps = [["اختر نوع محرك سيارتك", !!data.settings.engine, "car"], ["سجّل أول تعبئة كاملة", full >= 1, "fuel"], ["سجّل تعبئة كاملة ثانية ليظهر أول قياس", measured >= 1, "fuel"],
      ["أكمل 4 فترات ليبدأ كشف التغيرات (" + Math.min(4, measured) + " من 4)", measured >= 4, "fuel"]];
    $("startCard").hidden = steps.every((x) => x[1]);
    fill("steps", steps.map(([t, done, to]) => h("li", { class: done ? "done" : "" }, h("span", {}, t), done ? h("span", { class: "badge high" }, "تم") : btn("ابدأ", () => openTab(to), "", t))));
  }

  let carShown = "";
  function renderCar() {
    const c = CAR.COLORS[data.settings.color] || CAR.COLORS.blue;
    $("stage").style.setProperty("--paint", c[1]);
    const look = data.settings.look, key = look + ui.view;
    if (carShown === key) return;
    carShown = key; $("carView").dataset.view = ui.view;
    $("carView").innerHTML = look === "draw" ? CAR.views[ui.view]() : CAR.photo(ui.view);
    const img = $("carView").querySelector("img");
    if (img) img.onerror = () => { $("carView").innerHTML = CAR.views[ui.view](); }; // إذا تعذر تحميل الصورة نعرض الرسم
  }
  function renderGauges(s) {
    const f = I.fuelLevel(data, s.kmpl), low = f.known && f.percent <= 15;
    G.draw($("gFuel"), { label: "مستوى الوقود", value: f.known ? f.percent : null, min: 0, max: 100, big: f.known ? U.fmt(f.percent) + "%" : "—", unit: f.known ? "تقديري" : "", tone: low ? "warn" : "blue",
      sub: f.known ? "حوالي " + U.fmt(f.liters) + " لتر" : f.reason, ticks: [{ v: 0, t: "E" }, { v: 50, t: "½" }, { v: 100, t: "F" }] });
    fill("gFuelText", f.known ? [(low ? "الوقود منخفض. " : "") + "حوالي " + U.fmt(f.liters) + " لتر، تكفي " + U.fmt(f.range) + " كم تقريبًا.", h("br"), U.bidi(I.daysBetween(f.odo.date, U.localDate()) > 3 ? "هذا وضع يوم " + f.odo.date + ". حدّث العداد لتقدير اليوم." : "محسوب عند العداد " + U.fmt(f.odo.value) + ".")] : f.reason);
    const ref = A.REFERENCE[data.settings.engine], bad = s.last && s.last.status === "low", max = s.kmpl > 20 ? 30 : 20;
    G.draw($("gEff"), { label: "كفاءة الاستهلاك", value: s.kmpl, min: 0, max, big: s.kmpl ? U.fmt(s.kmpl, 1) : "—", unit: "كم/لتر", tone: bad ? "warn" : "green", sub: s.last ? STATUS[s.last.status] : "",
      ticks: [0, 0.25, 0.5, 0.75, 1].map((x) => ({ v: max * x, t: String(max * x) })), marks: ref ? [{ v: ref, cls: "ref" }] : [] });
    fill("gEffText", s.last ? ["آخر فترة: " + U.fmt(s.last.kmpl, 1) + "، " + STATUS[s.last.status], ref ? [h("br"), "العلامة البيضاء: مرجع EPA " + U.fmt(ref, 1)] : []].flat() : "يظهر بعد تعبئتين كاملتين.");
  }

  // الرسم الرئيسي في اللوحة: يومي أو شهري أو لكل فترة مقاسة
  function renderMain(s) {
    const { chartView: v, chartMetric: k } = ui, ok = s.segments.filter((g) => g.status !== "suspect");
    const name = { kmpl: "كفاءة الاستهلاك (كم/لتر)", l100: "الاستهلاك (لتر/100كم)", costKm: "تكلفة الكيلومتر (" + cur() + ")", liters: "اللترات", cost: "تكلفة الوقود (" + cur() + ")" }[k];
    const ratio = { kmpl: (d) => d.km / d.liters, l100: (d) => (d.liters / d.km) * 100, costKm: (d) => d.cost / d.km }[k]; // نسب لا تُجمع، بل تُحسب من المسافة واللترات
    let points = [], hint = "";
    if (v === "daily" && ok.length) {
      const end = ok[ok.length - 1].date, from = I.addDays(end, -29);
      points = I.daily(s.segments, from, end).map((d) => ({ label: d.date.slice(5).replace("-", "/"), full: d.date, value: ratio ? (d.liters ? ratio(d) : null) : d[k] }));
      hint = "من " + from + " إلى " + end + ". متوسط يومي: نوزّع كل فترة مقاسة على أيامها بالتساوي، وليس قياسًا منفصلًا لكل يوم.";
    } else if (v === "monthly") {
      points = A.monthly(data, s.segments).slice(-12).map((m) => ({ label: m.month.replace("-", "/"), full: monthName(m.month), value: k === "cost" ? m.spent : k === "l100" ? (m.kmpl ? 100 / m.kmpl : null) : m[k], tip: ["التعبئات: " + m.fills] }));
      hint = ratio ? "كل فترة تُحسب في الشهر الذي انتهت فيه." : "مجموع تعبئات كل شهر.";
    } else if (v === "period") {
      points = segmentPoints(s.segments, k, (g) => "الحالة: " + STATUS[g.status]).slice(-20).map((x) => (k === "costKm" ? { ...x, flag: false } : x));
      hint = k === "costKm" ? "تتأثر بسعر اللتر وبكفاءة السيارة معًا." : ratio ? (k === "kmpl" ? "الأعلى أفضل" : "الأقل أفضل") + "، والمعيّن البرتقالي فترة غير طبيعية." : "من كل تعبئة كاملة إلى التي بعدها.";
    }
    const eff = !!ratio, green = k === "kmpl" || k === "l100", line = eff && v !== "monthly"; // الأعمدة تظهر من أول شهر، والخط يحتاج نقطتين
    $("mainTitle").textContent = name;
    $("mainHint").textContent = U.bidi(hint + (hint ? " الأقدم يمينًا والأحدث يسارًا." : ""));
    C.draw($("homeChart"), { type: line ? "line" : "bar", title: name, unit: { kmpl: "كم/لتر", l100: "لتر/100كم", costKm: cur() + "/كم", liters: "لتر", cost: cur() }[k], digits: k === "costKm" ? 3 : eff ? 2 : 1, color: green ? "green" : "blue", dots: v !== "daily", points,
      ref: eff && s.kmpl ? { name: "المتوسط", value: s[k] } : null, empty: "يظهر هذا الرسم بعد تسجيل بيانات كافية." });
  }

  // ---------- المقارنة ----------
  function rangeOf(v) {
    const t = U.localDate();
    return v === "d0" ? { from: I.addDays(t, -29), to: t } : v === "d30" ? { from: I.addDays(t, -59), to: I.addDays(t, -30) } : I.monthRange(v);
  }
  const knownMonths = () => [...new Set([...data.fills, ...data.trips, ...data.maintenance].map((x) => x.date.slice(0, 7)).concat(U.localDate().slice(0, 7)))].sort().reverse();
  function keepOptions(id, options, first) { // يحدّث القائمة دون أن يضيع اختيارك
    const n = $(id), old = n.value || first;
    n.replaceChildren(...options); n.value = old; if (!n.value) n.value = first;
  }
  const CMP = { kmpl: (n) => U.fmt(n, 2), costKm: (n) => U.fmt(n, 3), spent: (n) => U.fmt(n, 0), km: (n) => U.fmt(n), liters: (n) => U.fmt(n, 1), service: (n) => U.fmt(n, 0) };
  const UNIT = () => ({ kmpl: "كم/لتر", costKm: cur() + "/كم", spent: cur(), km: "كم", liters: "لتر", service: cur() });
  const changeText = (r) => r.change == null ? "لا مقارنة" : Math.abs(r.change) < 0.005 ? "بلا تغيير" : (r.change > 0 ? "زيادة " : "نقص ") + U.fmt(Math.abs(r.change) * 100) + "%";
  function compareRows(s, a, b, keys) {
    return I.compare(data, s.segments, a, b).filter((r) => !keys || keys.includes(r.key)).map((r) => {
      const top = Math.max(r.a || 0, r.b || 0), u = UNIT()[r.key];
      const bar = (v, cls, who) => { const i = h("i"); i.style.width = v && top ? (v / top) * 100 + "%" : "0"; return h("div", { class: cls }, h("span", { class: "t" }, i), h("span", { "aria-label": who + ": " + (v == null ? "لا يوجد قياس" : CMP[r.key](v) + " " + u) }, v == null ? "لا قياس" : CMP[r.key](v))); };
      return h("div", { class: "cmp" }, h("div", {}, r.name, h("br"), h("small", { class: "muted" }, u)), h("div", { class: "bars" }, bar(r.a, "a", "الأولى"), bar(r.b, "b", "الثانية")), h("span", { class: "badge " + r.tone }, changeText(r)));
    });
  }
  function renderCompare(s) {
    const opts = () => [option("d0", "آخر 30 يومًا"), option("d30", "الـ30 يومًا التي قبلها"), ...knownMonths().map((m) => option(m, monthName(m)))];
    keepOptions("cmpA", opts(), "d0"); keepOptions("cmpB", opts(), "d30");
    fill("compare", compareRows(s, rangeOf($("cmpA").value), rangeOf($("cmpB").value)));
  }

  function renderLast3(s) {
    const p = I.lastPeriods(s.segments), names = ["الأخيرة", "التي قبلها", "الأقدم"];
    fill("last3Head", h("tr", {}, h("th", {}, ""), p.map((_, i) => h("th", {}, names[i]))));
    const line = (label, f) => h("tr", {}, h("th", { scope: "row" }, label), p.map((g) => h("td", {}, f(g))));
    fill("last3", p.length ? [line("انتهت في", (g) => g.date.slice(2).replace(/-/g, "/")), line("كم/لتر", (g) => U.fmt(g.kmpl, 2)), line("لتر/100كم", (g) => U.fmt(g.l100, 2)), line(cur() + "/كم", (g) => U.fmt(g.costKm, 3)), line("المسافة (كم)", (g) => U.fmt(g.km)), line("الاستهلاك", (g) => h("span", { class: "badge " + g.status }, USE[g.status]))]
      : emptyRow(4, "بانتظار تسجيل التعبئات. تظهر المقارنة بعد أول فترة مقاسة."));
  }

  function renderDash(s) {
    $("average").textContent = s.kmpl ? U.fmt(s.kmpl, 2) + " كم/لتر" : "—";
    $("averageAlt").textContent = s.kmpl ? "أي " + U.fmt(s.l100, 2) + " لتر لكل 100 كم" : "سجّل تعبئتين كاملتين لظهور أول قياس";
    const month = U.localDate().slice(0, 7), thisMonth = data.fills.filter((f) => f.date.startsWith(month));
    fill("lastStatus", h("div", {}, h("span", { class: "muted" }, "مصروف هذا الشهر: "), money(thisMonth.reduce((a, f) => a + f.liters * f.price, 0))),
      s.last ? h("div", {}, h("span", { class: "muted" }, "آخر فترة: " + U.fmt(s.last.kmpl, 2) + " كم/لتر "), badge(s.last.status)) : []);
    fill("stats",
      stat("تكلفة الكيلومتر", money(s.costKm, 3)), stat("تكلفة 100 كم", money(s.cost100)),
      stat("إجمالي المسافة", U.fmt(s.distance) + " كم", "المقاس منها: " + U.fmt(s.km) + " كم"),
      stat("عدد التعبئات", U.fmt(s.count), "الإجمالي: " + money(s.spent)));
    $("dashText").textContent = A.analysisText(s.segments);
    renderMain(s); renderCompare(s); renderLast3(s);
    const recent = data.fills.slice(-5).reverse();
    fill("recent", recent.length ? recent.map((f) => row([f.date, U.fmt(f.odometer), U.fmt(f.liters, 1), money(f.liters * f.price)])) : emptyRow(4, "لا توجد تعبئات بعد."));
  }

  function anomalyItems(segments) {
    const odd = segments.filter((g) => ["low", "high", "suspect"].includes(g.status)).reverse();
    if (!odd.length) return [{ text: segments.some((g) => g.status === "normal") ? "لم نجد تغيرات غير طبيعية في هذه الفترة." : "يبدأ الاكتشاف من الفترة المقاسة الرابعة، بعد معرفة معدلك المعتاد." }];
    return odd.map((g) => ({ status: g.status, text: g.fromDate + " إلى " + g.date + ": " + U.fmt(g.kmpl, 2) + " كم/لتر. " +
      (g.status === "suspect" ? "نتيجة غير منطقية، مستبعدة من المتوسط." : "معدلك حينها " + U.fmt(g.baseline, 2) + "، والفرق " + U.fmt(Math.abs(g.change) * 100, 1) + "%.") }));
  }
  const anomalyList = (segments) => anomalyItems(segments).map((x) => h("li", { class: x.status ? "" : "muted" }, x.status ? [badge(x.status), " "] : [], x.text));

  function renderAnalysis(s) {
    $("analysis").textContent = A.analysisText(s.segments) + (s.excluded ? " فترات مستبعدة من المتوسط لأن نتيجتها غير منطقية: " + s.excluded + "." : "");
    const judged = s.segments.filter((g) => g.status !== "suspect" && g.status !== "short"), by = [...judged].sort((a, b) => a.kmpl - b.kmpl);
    const lastBase = [...s.segments].reverse().find((g) => g.baseline), t = s.trend;
    fill("anStats",
      stat("معدلك المعتاد", lastBase ? U.fmt(lastBase.baseline, 2) + " كم/لتر" : "—", lastBase ? "وسيط فتراتك السابقة" : "يظهر من الفترة الرابعة"),
      stat("الاتجاه", !t ? "—" : t.direction === "down" ? "تراجع " + U.fmt(-t.change * 100, 1) + "%" : t.direction === "up" ? "تحسن " + U.fmt(t.change * 100, 1) + "%" : "مستقر", t ? "آخر 3 فترات مقابل ما قبلها" : "يحتاج 6 فترات"),
      stat("أفضل فترة", by.length ? U.fmt(by[by.length - 1].kmpl, 2) + " كم/لتر" : "—", by.length ? by[by.length - 1].date : null),
      stat("أضعف فترة", by.length ? U.fmt(by[0].kmpl, 2) + " كم/لتر" : "—", by.length ? by[0].date : null));
    effChart("anChart", s.segments, s.kmpl);
    fill("anAnomalies", anomalyList(s.segments));
    fill("anSegs", segRows(s.segments)); labelCells("anSegs");
  }
  const segRows = (segments) => segments.length ? [...segments].reverse().map((g) => row([g.fromDate, g.date, U.fmt(g.km), U.fmt(g.liters, 1), U.fmt(g.kmpl, 2), U.fmt(g.l100, 2), money(g.costKm, 3), badge(g.status)])) : emptyRow(8, "لا توجد فترات مقاسة.");

  function renderFuel(s) {
    const byId = Object.fromEntries(s.segments.map((x) => [x.id, x]));
    const rows = data.fills.map((f, i) => {
      const g = byId[f.id], prev = data.fills[i - 1];
      return row([
        f.date, U.fmt(f.odometer), prev ? U.fmt(f.odometer - prev.odometer) + " كم" : "—", U.fmt(f.liters, 2), money(f.liters * f.price),
        g ? U.fmt(g.kmpl, 2) : "—", g ? money(g.costKm, 3) : "—",
        g ? badge(g.status) : h("span", { class: "badge" }, f.missed ? "بداية بعد نسيان" : f.full ? "نقطة بداية" : "جزئية"),
        [btn("تعديل", () => startEditFill(f), "", "تعديل تعبئة " + f.date), btn("حذف", () => remove("fills", f, "تعبئة " + f.date, "حُذفت التعبئة"), "danger", "حذف تعبئة " + f.date)],
      ]);
    }).reverse();
    fill("records", rows.length ? rows : emptyRow(9, "لا توجد تعبئات بعد. سجّل أول تعبئة من النموذج أعلاه."));
    labelCells("records");
    if (!editFill && !val("price") && data.fills.length) $("price").value = data.fills[data.fills.length - 1].price;
    updateFillTotal();
  }

  // ---------- الصيانة ----------
  function remaining(x) {
    const km = x.kmLeft == null ? "" : x.kmLeft > 0 ? "باقي " + U.fmt(x.kmLeft) + " كم" : "تجاوزته بـ" + U.fmt(-x.kmLeft) + " كم";
    const d = x.daysLeft == null ? "" : x.daysLeft > 0 ? "باقي (بالأيام): " + U.fmt(x.daysLeft) : x.daysLeft === 0 ? "الموعد اليوم" : "تأخر (بالأيام): " + U.fmt(-x.daysLeft);
    return [km, d].filter(Boolean).join("، ");
  }
  const nextText = (m) => [m.nextKm ? "عند " + U.fmt(m.odometer + m.nextKm) + " كم" : "", m.nextMonths ? "قبل " + I.addMonths(m.date, m.nextMonths) : ""].filter(Boolean).join("، ") || "—";
  function renderMaint() {
    fill("servItems", I.maintenance(data, U.localDate()).map((x) => h("article", { class: "item " + x.state },
      h("header", {}, icon(I.TYPES[x.type][1]), h("b", {}, itemName(x)), h("span", { class: "badge " + x.state }, DUE[x.state])),
      x.dueOdo || x.dueDate ? [h("p", { class: "left" }, remaining(x)), meter(x.used)] : [],
      h("p", {}, x.last ? "آخر مرة: " + x.last.date + " عند " + U.fmt(x.last.odometer) + " كم" : "لم تسجل هذا البند بعد."),
      x.state === "noplan" ? btn("حدد الموعد", () => startEditServ(x.last), "", "حدد موعد " + itemName(x)) : btn("سجّل الآن", () => startServ(x), "", "سجّل " + itemName(x)))));
    const year = U.localDate().slice(0, 4), all = I.serviceCosts(data.maintenance), now = I.serviceCosts(data.maintenance.filter((m) => m.date.startsWith(year)));
    $("servCostCard").hidden = !data.maintenance.length;
    fill("servTotals", stat("هذه السنة", now.total ? money(now.total) : "—"), stat("كل السجل", all.total ? money(all.total) : "—", all.unknown ? "سجلات بلا تكلفة: " + all.unknown : null));
    fill("servCosts", all.items.filter((x) => x.cost).map((x) => h("li", {}, h("div", { class: "line" }, h("b", {}, servName(x.type)), h("span", {}, money(x.cost))), meter(x.cost / all.total))));
    const list = [...data.maintenance].sort((a, b) => b.odometer - a.odometer);
    fill("servRecords", list.length ? list.map((m) => row([m.date, servName(m.type), U.fmt(m.odometer) + " كم", money(m.cost), nextText(m), m.note || "—",
      [btn("تعديل", () => startEditServ(m), "", "تعديل صيانة " + m.date), btn("حذف", () => remove("maintenance", m, servName(m.type) + "، " + m.date, "حُذفت الصيانة"), "danger", "حذف صيانة " + m.date)]])) : emptyRow(7, "لا توجد صيانة مسجلة بعد."));
    labelCells("servRecords");
    const odo = I.currentOdo(data);
    $("mOdo").placeholder = odo ? "آخر قراءة: " + U.fmt(odo.value) : "مثال 85000";
  }

  const duration = (m) => (m >= 60 ? Math.floor(m / 60) + " س " : "") + (m % 60 || m < 60 ? U.fmt(m % 60) + " د" : "");
  const two = (main, sub) => (sub ? [main, h("small", { class: "sub-line" }, sub)] : main);
  const place = (t) => (t.from && t.to ? t.from + " ← " + t.to : t.to || t.from || "—");
  function renderTrips(s) {
    const own = (f) => [...new Set(data.trips.flatMap(f).filter(Boolean))];
    fill("cities", [...new Set([...own((t) => [t.from, t.to]), "الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام", "الخبر", "الأحساء", "الطائف", "بريدة", "حائل", "تبوك", "أبها", "جازان", "نجران"])].map((c) => h("option", { value: c })));
    fill("roads", own((t) => [t.road]).map((c) => h("option", { value: c })));
    const groups = I.groupTrips(data.trips, ui.groupBy, s.kmpl, data.fills), km = groups.reduce((a, g) => a + g.km, 0), costs = I.tripCosts(data.trips, s.kmpl, data.fills), mins = data.trips.reduce((a, t) => a + (t.minutes || 0), 0);
    const longest = [...data.trips].sort((a, b) => b.km - a.km)[0], some = data.trips.length > 0;
    fill("tripTop", stat("الرحلات", U.fmt(data.trips.length), some ? "أطولها " + U.fmt(longest.km) + " كم" + (place(longest) === "—" ? "" : "، " + place(longest)) : null), stat("المسافة", some ? U.fmt(km) + " كم" : "—", mins ? "المدة المسجلة: " + duration(mins) : null),
      stat("تكلفة من قراءة السيارة", costs.measured.n ? money(costs.measured.cost) : "—", "الرحلات: " + costs.measured.n), stat("تكلفة تقديرية", costs.estimated.n ? money(costs.estimated.cost) : "—", costs.unknown ? "رحلات تنتظر أول قياس: " + costs.unknown : "الرحلات: " + costs.estimated.n));
    fill("tripGroups", groups.length ? groups.map((g) => h("li", {}, h("div", { class: "line" }, h("b", {}, g.name), h("span", {}, U.fmt(g.km) + " كم · " + (g.unknown === g.n ? "التكلفة غير معروفة" : money(g.cost)))),
      h("div", { class: "line hint" }, h("span", {}, "الرحلات: " + g.n), h("span", {}, g.unknown < g.n && g.km && !g.unknown ? "الكيلومتر: " + money(g.cost / g.km, 3) + (g.measured === g.n ? "، من قراءة السيارة" : "، تقديري") : "")), meter(km ? g.km / km : 0)))
      : h("li", { class: "muted" }, "سجّل رحلة مع المدينة والخط لتظهر هنا."));
    fill("tripStats", A.tripStats(data.trips).map((t) => row([TYPES[t.type], U.fmt(t.n), U.fmt(t.km) + " كم", U.fmt(t.share * 100) + "%", t.speed ? U.fmt(t.speed) + " كم/س" : "—", t.l100 ? U.fmt(t.l100, 1) + " (رحلات: " + t.readN + ")" : "—"])));
    const list = [...data.trips].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    fill("tripRecords", list.length ? list.map((t) => {
      const c = A.tripCost(t, s.kmpl, data.fills);
      return row([t.date, (t.name || "رحلة") + " · " + TYPES[t.type], two(place(t), t.road), U.fmt(t.km, 1), t.minutes ? two(duration(t.minutes), U.fmt(c.speed) + " كم/س") : "—", c.measured ? U.fmt(t.lPer100, 1) : "—", two(money(c.cost), c.liters ? U.fmt(c.liters, 2) + " لتر" : ""),
        h("span", { class: "badge" + (c.measured ? " good" : "") }, c.measured ? "قراءة السيارة" : c.liters ? "تقديري" : "لا يوجد متوسط بعد"),
        [btn("تعديل", () => startEditTrip(t), "", "تعديل رحلة " + t.date), btn("حذف", () => remove("trips", t, "رحلة " + t.date, "حُذفت الرحلة"), "danger", "حذف رحلة " + t.date)]]);
    }) : emptyRow(9, "لا توجد رحلات بعد."));
    labelCells("tripRecords");
  }

  // ---------- الحاسبة ----------
  function renderCalc(s) {
    const lastFill = data.fills[data.fills.length - 1];
    if (s.kmpl) ["cEff", "rEff"].forEach((id) => { if (!val(id)) $(id).value = s.kmpl.toFixed(2); });
    if (lastFill && !val("cPrice")) $("cPrice").value = lastFill.price;
    $("cSource").textContent = s.kmpl ? "متوسطك المقاس حاليًا " + U.fmt(s.kmpl, 2) + " كم/لتر، ويمكنك تغيير الرقم." : "لا يوجد قياس لسيارتك بعد، فأدخل رقمًا تقديريًا.";
    calculate();
  }
  function calculate() {
    const km = num("cKm") * ($("cRound").checked ? 2 : 1), eff = num("cEff"), price = num("cPrice");
    $("cOut").textContent = km > 0 && eff > 0 && price > 0
      ? "البنزين: " + U.fmt(km / eff, 1) + " لتر\nالتكلفة: " + money((km / eff) * price) + "\nتكلفة الكيلومتر: " + money(price / eff, 3)
      : "أدخل المسافة والاستهلاك والسعر لتظهر النتيجة.";
    const qk = num("qKm"), ql = num("qL");
    $("qOut").textContent = qk > 0 && ql > 0 ? U.fmt(qk / ql, 2) + " كم/لتر\n" + U.fmt((ql / qk) * 100, 2) + " لتر/100كم" : "أدخل المسافة واللترات لتظهر النتيجة.";
    const rl = num("rL"), re = num("rEff");
    $("rOut").textContent = rl > 0 && re > 0 ? "حوالي " + U.fmt(rl * re) + " كم" : "أدخل الكمية والاستهلاك لتظهر النتيجة.";
  }

  // ---------- التقارير ----------
  function periodData(s) {
    const p = $("period").value, r = /-/.test(p) ? I.monthRange(p) : { from: p === "all" ? "" : U.daysAgo(+p), to: "9999" };
    return { fills: I.within(data.fills, r), trips: I.within(data.trips, r), segments: I.within(s.segments, r), maintenance: I.within(data.maintenance, r) };
  }
  // جمل قصيرة من بيانات الفترة نفسها، بلا أي رقم مفترض
  function execSummary(s, p, t, month, previous) {
    const spent = p.fills.reduce((a, f) => a + f.liters * f.price, 0), liters = p.fills.reduce((a, f) => a + f.liters, 0), out = [];
    if (!p.fills.length) out.push("بانتظار تسجيل التعبئات: لا توجد تعبئات في هذه الفترة.");
    else out.push("صرفت " + money(spent) + " على البنزين مقابل " + U.fmt(liters, 1) + " لتر. التعبئات: " + p.fills.length + ".");
    if (t.kmpl) out.push("متوسط الاستهلاك " + U.fmt(t.kmpl, 2) + " كم/لتر (" + U.fmt(t.l100, 2) + " لتر/100كم)، وتكلفة كل 100 كم " + money(t.cost100) + "، على مسافة مقاسة " + U.fmt(t.km) + " كم.");
    else if (p.fills.length) out.push("لا توجد فترة مقاسة مكتملة هنا، لذلك لا نعرض متوسطًا.");
    if (month) { const r = I.compare(data, s.segments, I.monthRange(month), I.monthRange(previous))[0]; if (r.change != null) out.push(Math.abs(r.change) < 0.03 ? "الكفاءة قريبة من " + monthName(previous) + "." : "الكفاءة " + (r.change > 0 ? "أفضل" : "أقل") + " من " + monthName(previous) + " بنسبة " + U.fmt(Math.abs(r.change) * 100) + "%."); }
    const low = p.segments.filter((g) => g.status === "low").length, bad = p.segments.filter((g) => g.status === "suspect").length;
    if (low) out.push("فترات كان استهلاكها أعلى من المعتاد: " + low + ".");
    if (bad) out.push("فترات تحتاج مراجعة الإدخال ومستبعدة من المتوسط: " + bad + ".");
    const serv = I.serviceCosts(p.maintenance); if (serv.total) out.push("مصروف الصيانة " + money(serv.total) + ".");
    if (p.trips.length) { const c = I.tripCosts(p.trips, s.kmpl, data.fills); out.push("الرحلات المسجلة: " + p.trips.length + ". بقراءة من السيارة: " + c.measured.n + "، وتكلفتها تقديرية: " + c.estimated.n + "."); }
    return out;
  }
  // نموذج واحد للتقرير تستخدمه الشاشة وملف PDF، حتى تتطابق الأرقام دائمًا
  function reportModel(s) {
    const v = $("period").value, month = /-/.test(v) ? v : null, p = periodData(s), t = A.totals(p.segments), months = A.monthly(p, p.segments);
    const previous = month && I.addMonths(month + "-01", -1).slice(0, 7);
    return {
      p, t, months, month, previous, summary: execSummary(s, p, t, month, previous), date: U.localDate(), demo: !!realData,
      title: "تقرير " + data.settings.carName + " " + data.settings.carYear + "، " + $("period").selectedOptions[0].textContent,
      stats: [
        ["متوسط الاستهلاك", t.kmpl ? U.fmt(t.kmpl, 2) + " كم/لتر" : "—", t.l100 ? U.fmt(t.l100, 2) + " لتر/100كم" : null],
        ["تكلفة الكيلومتر", money(t.costKm, 3), "المسافة المقاسة: " + U.fmt(t.km) + " كم"],
        ["المصروف", money(p.fills.reduce((a, f) => a + f.liters * f.price, 0)), "التعبئات: " + p.fills.length],
        ["الرحلات المسجلة", U.fmt(p.trips.reduce((a, x) => a + x.km, 0)) + " كم", "العدد: " + p.trips.length]],
    };
  }
  function renderReports(s) {
    const chosen = $("period").value;
    fill("periodMonths", knownMonths().map((x) => option(x, monthName(x))));
    $("period").value = chosen; if (!$("period").value) $("period").value = "all";
    const m = reportModel(s), { p, t, months } = m;
    $("repCompareCard").hidden = !m.month;
    if (m.month) { $("repCompareTitle").textContent = monthName(m.month) + " مقابل " + monthName(m.previous); fill("repCompare", compareRows(s, I.monthRange(m.month), I.monthRange(m.previous))); }
    fill("repServ", p.maintenance.length ? [...p.maintenance].reverse().map((x) => row([x.date, servName(x.type), U.fmt(x.odometer) + " كم", money(x.cost), x.note || "—"])) : emptyRow(5, "لا توجد صيانة في هذه الفترة.")); labelCells("repServ");
    $("reportTitle").textContent = m.title;
    fill("repSummary", m.summary.map((x) => h("li", {}, x)));
    const l = logs(s, p);
    fill("repFills", l.fills.length ? l.fills.map(row) : emptyRow(7, "لا توجد تعبئات في هذه الفترة.")); labelCells("repFills");
    fill("repTrips", l.trips.length ? l.trips.map(row) : emptyRow(8, "لا توجد رحلات في هذه الفترة.")); labelCells("repTrips");
    fill("reportStats", m.stats.map((x) => stat(...x)));
    effChart("chEff", p.segments, t.kmpl);
    C.draw($("chCost"), { type: "line", color: "blue", title: "تكلفة الكيلومتر لكل فترة", unit: cur() + "/كم", digits: 3, empty: "يظهر الرسم بعد قياس فترتين على الأقل.",
      points: segmentPoints(p.segments, "costKm", (g) => "سعر اللتر: " + U.fmt(g.cost / g.liters, 2)).map((x) => ({ ...x, flag: false })), ref: t.costKm ? { name: "المتوسط", value: t.costKm } : null });
    C.draw($("chMonth"), { type: "bar", color: "blue", title: "المصروف الشهري", unit: cur(), digits: 0,
      points: months.map((x) => ({ label: x.month.replace("-", "/"), value: x.spent, tip: [U.fmt(x.liters, 1) + " لتر، التعبئات: " + x.fills] })) });
    fill("anomalies", anomalyList(p.segments));
    fill("monthRows", months.length ? [...months].reverse().map((x) => row([x.month, U.fmt(x.fills), U.fmt(x.liters, 1), money(x.spent), U.fmt(x.kmpl, 2), money(x.costKm, 3)])) : emptyRow(6, "لا توجد بيانات في هذه الفترة."));
    fill("segRows", segRows(p.segments));
    labelCells("monthRows"); labelCells("segRows");
  }
  // سجلات الفترة، الأحدث أولًا. تستخدمها الشاشة وملف PDF
  function logs(s, p) {
    const by = Object.fromEntries(s.segments.map((g) => [g.id, g]));
    return {
      fills: [...p.fills].reverse().map((f) => [f.date, U.fmt(f.odometer), U.fmt(f.liters, 2), U.fmt(f.price, 2), money(f.liters * f.price), f.full ? "كاملة" : "جزئية", by[f.id] ? U.fmt(by[f.id].kmpl, 2) : "—"]),
      trips: [...p.trips].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)).map((t) => { const c = A.tripCost(t, s.kmpl, data.fills); return [t.date, t.name || (place(t) === "—" ? "رحلة" : place(t)), TYPES[t.type], U.fmt(t.km, 1), t.minutes ? duration(t.minutes) : "—", c.measured ? U.fmt(t.lPer100, 1) : "—", money(c.cost), c.measured ? "قراءة السيارة" : c.liters ? "تقديري" : "لا يوجد متوسط"]; }),
    };
  }
  const reportName = (m, ext) => "fuel-guard-" + (m.month || "report-" + U.localDate()) + "." + ext;
  async function exportPdf() {
    const s = A.summary(data), m = reportModel(s), pts = (k) => segmentPoints(m.p.segments, k, () => "");
    m.charts = [
      { type: "line", title: "كفاءة الاستهلاك (كم/لتر)", points: pts("kmpl"), ref: m.t.kmpl, digits: 2 },
      { type: "line", color: "blue", title: "تكلفة الكيلومتر (" + cur() + ")", points: pts("costKm").map((x) => ({ ...x, flag: false })), ref: m.t.costKm, digits: 3 },
      { type: "bar", color: "blue", title: "المصروف الشهري (" + cur() + ")", points: m.months.slice(-12).map((x) => ({ label: x.month.replace("-", "/"), value: x.spent })) }];
    m.notes = anomalyItems(m.p.segments).map((x) => (x.status ? STATUS[x.status] + ": " : "") + x.text);
    m.tables = [
      { title: "ملخص شهري", heads: ["الشهر", "التعبئات", "اللترات", "المصروف", "كم/لتر", "التكلفة/كم"], rows: [...m.months].reverse().map((x) => [x.month, x.fills, U.fmt(x.liters, 1), money(x.spent), U.fmt(x.kmpl, 2), money(x.costKm, 3)]) },
      { title: "الفترات المقاسة", widths: [1.1, 1.1, 0.7, 0.7, 0.8, 1, 1, 1.6], heads: ["من", "إلى", "كم", "لتر", "كم/لتر", "لتر/100كم", "التكلفة/كم", "الحالة"], rows: [...m.p.segments].reverse().map((g) => [g.fromDate, g.date, U.fmt(g.km), U.fmt(g.liters, 1), U.fmt(g.kmpl, 2), U.fmt(g.l100, 2), money(g.costKm, 3), STATUS[g.status]]) }];
    if (m.month) m.tables.unshift({ title: monthName(m.month) + " مقابل " + monthName(m.previous), heads: ["المؤشر", "الوحدة", monthName(m.month), monthName(m.previous), "التغير"],
      rows: I.compare(data, s.segments, I.monthRange(m.month), I.monthRange(m.previous)).map((r) => [r.name, UNIT()[r.key], r.a == null ? "—" : CMP[r.key](r.a), r.b == null ? "—" : CMP[r.key](r.b), changeText(r)]) });
    const g = I.groupTrips(m.p.trips, "route", s.kmpl, data.fills);
    if (g.length) m.tables.push({ title: "الرحلات حسب المسار", heads: ["المسار", "الرحلات", "المسافة", "التكلفة"], rows: g.map((x) => [x.name, x.n, U.fmt(x.km) + " كم", x.unknown === x.n ? "—" : money(x.cost)]) });
    const l = logs(s, m.p), MAX = 120; // حد يحمي ذاكرة الجوال، والسجل الكامل في Excel
    const log = (title, heads, widths, rows) => rows.length && m.tables.push({ title, heads, widths, rows: rows.slice(0, MAX), note: rows.length > MAX ? "أحدث " + MAX + " سجلًا من " + rows.length + ". السجل الكامل في ملف Excel." : "" });
    log("سجل التعبئات", ["التاريخ", "العداد", "اللترات", "سعر اللتر", "التكلفة", "التعبئة", "كم/لتر"], null, l.fills);
    log("سجل الرحلات", ["التاريخ", "الرحلة", "الطريق", "كم", "المدة", "لتر/100كم", "التكلفة", "المصدر"], [1.2, 2, 1.1, 0.8, 1, 1, 1.1, 1.2], l.trips);
    log("سجل الصيانة", ["التاريخ", "البند", "العداد", "التكلفة", "ملاحظة"], [1, 1.3, 1, 1, 2], [...m.p.maintenance].reverse().map((x) => [x.date, servName(x.type), U.fmt(x.odometer) + " كم", money(x.cost), x.note || "—"]));
    await saveFile(reportName(m, "pdf"), await pdf.create(m), "application/pdf");
  }
  async function exportXlsx() {
    const s = A.summary(data), m = reportModel(s), { p, t } = m, by = Object.fromEntries(s.segments.map((g) => [g.id, g])), n = (x) => (x == null ? null : +x.toFixed(3)), c = " (" + cur() + ")";
    const sum = (l, f) => n(l.reduce((a, x) => a + f(x), 0));
    await saveFile(reportName(m, "xlsx"), xlsx.create([
      { name: "ملخص", heads: ["البند", "القيمة", "الوحدة"], rows: [["التقرير", m.title, null], ["تاريخ الإنشاء", m.date, null], ...(realData ? [["تنبيه", "بيانات توضيحية وهمية", null]] : []),
        ["متوسط الاستهلاك", n(t.kmpl), "كم/لتر"], ["متوسط الاستهلاك", n(t.l100), "لتر/100كم"], ["تكلفة الكيلومتر", n(t.costKm), cur()], ["المسافة المقاسة", n(t.km), "كم"], ["مصروف الوقود", sum(p.fills, (f) => f.liters * f.price), cur()], ["اللترات", sum(p.fills, (f) => f.liters), "لتر"], ["مصروف الصيانة", sum(p.maintenance, (x) => x.cost || 0), cur()], ["مسافة الرحلات المسجلة", sum(p.trips, (x) => x.km), "كم"], ...m.summary.map((x, i) => [i ? null : "الملخص التنفيذي", x, null])] },
      { name: "شهري", heads: ["الشهر", "التعبئات", "اللترات", "المصروف" + c, "كم/لتر", "التكلفة لكل كم" + c], rows: m.months.map((x) => [x.month, x.fills, n(x.liters), n(x.spent), n(x.kmpl), n(x.costKm)]) },
      { name: "التعبئات", heads: ["التاريخ", "العداد", "اللترات", "سعر اللتر" + c, "التكلفة" + c, "ممتلئ", "كم/لتر", "التكلفة لكل كم" + c, "الحالة", "ملاحظة"], rows: p.fills.map((f) => { const g = by[f.id]; return [f.date, f.odometer, f.liters, f.price, n(f.liters * f.price), f.full ? "نعم" : "لا", g ? n(g.kmpl) : null, g ? n(g.costKm) : null, g ? STATUS[g.status] : null, f.note]; }) },
      { name: "الفترات", heads: ["من", "إلى", "كم", "لتر", "كم/لتر", "لتر/100كم", "التكلفة لكل كم" + c, "الحالة"], rows: p.segments.map((g) => [g.fromDate, g.date, g.km, n(g.liters), n(g.kmpl), n(g.l100), n(g.costKm), STATUS[g.status]]) },
      { name: "الرحلات", heads: ["التاريخ", "الرحلة", "من", "إلى", "الخط", "النوع", "كم", "الدقائق", "اللترات", "التكلفة" + c, "المصدر"], rows: p.trips.map((x) => { const k = A.tripCost(x, s.kmpl, data.fills); return [x.date, x.name, x.from, x.to, x.road, TYPES[x.type], x.km, x.minutes, n(k.liters), n(k.cost), k.measured ? "قراءة السيارة" : k.liters ? "تقديري" : "لا يوجد متوسط"]; }) },
      { name: "الصيانة", heads: ["التاريخ", "البند", "العداد", "التكلفة" + c, "بعد كم", "بعد أشهر", "ملاحظة"], rows: p.maintenance.map((x) => [x.date, servName(x.type), x.odometer, x.cost, x.nextKm, x.nextMonths, x.note]) },
    ]), xlsx.MIME);
  }

  // ---------- التوفير ----------
  function renderSaving(s) {
    const months = A.monthly(data, s.segments), now = U.localDate().slice(0, 7), done = months.filter((m) => m.month < now && m.fills), cur0 = months.find((m) => m.month === now);
    const [b, a] = done.slice(-2), results = data.experiments.map((e) => A.evaluateExperiment(e, data.experiments, s.segments)), better = results.filter((r) => r.ready && r.verdict === "better");
    fill("saveStats",
      stat("وقود هذا الشهر", data.fills.length ? money(cur0 ? cur0.spent : 0) : "—", "الشهر لم ينتهِ بعد"),
      stat("متوسط الشهر", done.length ? money(done.reduce((x, m) => x + m.spent, 0) / done.length) : "—", done.length ? "أشهر مكتملة فيها تعبئات: " + done.length : "يظهر بعد أول شهر مكتمل"),
      stat("تكلفة كل 100 كم", money(s.cost100), s.cost100 ? "من فتراتك المقاسة" : "بانتظار تسجيل التعبئات"),
      stat("تحسن مقاس", better.length ? "تجارب: " + better.length : "لا يوجد بعد", better.length ? "التفاصيل بالأسفل" : results.length ? "التجارب لم تثبت تحسنًا حتى الآن" : "ابدأ تجربة لقياس الأثر"));
    const spent = ui.saveMetric === "spent", points = months.slice(-12).map((m) => ({ label: m.month.replace("-", "/"), full: monthName(m.month) + (m.month === now ? " (لم ينتهِ)" : ""), value: spent ? m.spent : m.costKm == null ? null : m.costKm * 100 }));
    C.draw($("saveChart"), { type: "bar", color: "blue", title: spent ? "مصروف الوقود الشهري" : "تكلفة كل 100 كم حسب الشهر", unit: cur(), digits: spent ? 0 : 2, points, empty: "بانتظار تسجيل التعبئات." });
    $("saveCompareCard").hidden = !a;
    if (a) {
      $("saveCompareTitle").textContent = monthName(a.month) + " مقابل " + monthName(b.month);
      fill("saveCompare", compareRows(s, I.monthRange(a.month), I.monthRange(b.month), ["spent", "costKm", "kmpl", "km"]));
    }
  }
  function beforeAfter(r) {
    const top = Math.max(r.before, r.after), bar = (name, v, cls) => { const i = h("i"); i.style.width = (v / top) * 100 + "%"; return h("div", { class: cls }, h("span", { class: "t" }, i), h("span", {}, name + " " + U.fmt(v, 2))); };
    return h("div", { class: "cmp" }, h("small", { class: "muted" }, "كم/لتر"), h("div", { class: "bars" }, bar("قبل", r.before, "b"), bar("بعد", r.after, "a")), h("span", { class: "badge " + { better: "good", worse: "bad", unclear: "" }[r.verdict] }, { better: "تحسن", worse: "تراجع", unclear: "غير مؤكد" }[r.verdict]));
  }

  // ---------- التوصيات والتجارب ----------
  function renderAdvice(s) {
    const part = (a, b) => [h("dt", {}, a), h("dd", {}, b)];
    fill("recs", A.recommendations(data).map((r) => h("div", { class: "card rec" }, h("h3", {}, r.title),
      h("span", { class: "badge" + (r.level === "serious" || r.level === "warning" ? " low" : "") }, r.basis),
      h("dl", {}, part("لماذا؟", r.why), part("ماذا تفعل؟", r.action), part("المتابعة", r.measure)))));
    renderSaving(s);
    fill("experiments", [...data.experiments].reverse().map((e) => {
      const r = A.evaluateExperiment(e, data.experiments, s.segments);
      const text = !r.ready ? "لا توجد نتيجة بعد. الفترات قبل التغيير: " + r.nBefore + " من 3، وبعده: " + r.nAfter + " من 3."
        : "قبل: " + U.fmt(r.before, 2) + " كم/لتر، وبعد: " + U.fmt(r.after, 2) + " كم/لتر (" + (r.change > 0 ? "زيادة " : "انخفاض ") + U.fmt(Math.abs(r.change) * 100, 1) + "%). " +
          (r.verdict === "unclear" ? "الفرق ضمن التذبذب الطبيعي، فلا يمكن الجزم بوجود أثر."
            : r.verdict === "better" ? "تحسن مقاس يعادل " + U.fmt(r.litersDiff, 1) + " لتر منذ التغيير، أي حوالي " + money(r.litersDiff * data.fills[data.fills.length - 1].price) + " بسعر آخر تعبئة. قد تشارك عوامل أخرى مثل الطقس ونوع الطريق."
            : "الكفاءة انخفضت بعد التغيير. قد تشارك عوامل أخرى مثل الطقس ونوع الطريق.");
      return h("div", { class: "card" }, h("h3", {}, e.name), h("p", { class: "muted" }, "منذ " + e.date + " عند " + U.fmt(e.odometer) + " كم"), r.ready ? beforeAfter(r) : meter((Math.min(3, r.nBefore) + Math.min(3, r.nAfter)) / 6), h("p", { class: "exp-text" }, text),
        btn("حذف التجربة", () => remove("experiments", e, "تجربة «" + e.name + "»", "حُذفت التجربة"), "danger"));
    }));
  }

  // ---------- الإعدادات ----------
  function renderSettings() {
    const s = data.settings, ref = A.REFERENCE[s.engine];
    if (!setDirty) { // لا نمسح ما تكتبه إذا وصل تحديث من جهاز آخر
    $("sName").value = s.carName; $("sYear").value = s.carYear; $("sEngine").value = s.engine; $("sTank").value = s.tankLiters; $("sCur").value = s.currency; $("sColor").value = CAR.COLORS[s.color] ? s.color : "blue"; $("sLook").value = s.look; }
    $("refHint").textContent = ref ? "مرجع EPA الأمريكي المدمج لهذا المحرك " + U.fmt(ref, 1) + " كم/لتر. هو اختبار معياري للمقارنة وليس قياسًا لسيارتك."
      : "اختر المحرك لعرض رقم مرجعي للمقارنة.";
    $("backupInfo").textContent = U.bidi("آخر تصدير: " + (s.lastExport || "لم يتم بعد") + ". التعبئات: " + data.fills.length + "، الرحلات: " + data.trips.length + "، الصيانة: " + data.maintenance.length + ".");
  }
  // تُقرأ عند فتح الصفحة وبعد كل حفظ فقط، ولا يُعاد رسمها إلا إذا تغيّرت
  let backupsShown = "";
  async function renderBackups() {
    if (tab !== "car" || phase !== "ready") return;
    let list;
    try { list = await store.listBackups(); } catch (e) { backupsShown = ""; fill("backupList", h("li", { class: "muted" }, "تعذر تحميل القائمة الآن.")); return; }
    const key = JSON.stringify(list);
    if (key === backupsShown) return;
    backupsShown = key;
    fill("backupList", list.length ? list.map((b) => h("li", {}, new Date(b.time).toLocaleString("en-GB", { dateStyle: "short", timeStyle: "short" }) + "، التعبئات: " + b.fills + "، الرحلات: " + b.trips + " ", btn("استعادة", async () => {
      if (realData) return toast("أنهِ عرض البيانات التوضيحية أولًا.");
      if (!(await ask("استعادة هذه النسخة بدل بياناتك الحالية؟ سنحفظ نسخة من الحالية أولًا.", "استعادة"))) return;
      let old = null;
      try { old = await store.getBackup(b.id); } catch (e) { /* الرسالة بالأسفل */ }
      if (!old) return toast("تعذرت قراءة هذه النسخة، ولم نغيّر شيئًا.");
      commit((d) => Object.assign(d, old), "تمت الاستعادة", { backup: true, undo: true });
    }))) : h("li", { class: "muted" }, "تُنشأ أول نسخة تلقائيًا بعد تسجيل بيانات."));
  }

  // ---------- النماذج ----------
  function updateFillTotal() {
    const t = num("liters") * num("price");
    $("fillTotal").textContent = t > 0 ? "إجمالي التعبئة: " + money(t) : "الإجمالي يظهر هنا بعد إدخال الكمية والسعر.";
  }
  let newFillId, newTripId; // ثابتان حتى ينجح الحفظ، فلا تتكرر التعبئة عند إعادة المحاولة
  function resetFill() {
    editFill = null; newFillId = U.uid(); $("fillForm").reset(); $("date").value = U.localDate(); $("fillError").textContent = "";
    $("fillTitle").textContent = "تسجيل تعبئة بنزين"; $("fillSave").textContent = "حفظ التعبئة"; $("fillCancel").hidden = true;
  }
  function startEditFill(f) {
    resetFill(); editFill = f.id;
    $("date").value = f.date; $("odometer").value = f.odometer; $("liters").value = f.liters; $("price").value = f.price;
    $("full").value = f.full ? "yes" : "no"; $("missed").checked = f.missed; $("note").value = f.note;
    $("fillTitle").textContent = U.bidi("تعديل تعبئة " + f.date); $("fillSave").textContent = "حفظ التعديل"; $("fillCancel").hidden = false;
    updateFillTotal(); $("fillForm").scrollIntoView(); $("odometer").focus();
  }
  $("fillForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = { id: editFill || newFillId,  date: val("date"), odometer: num("odometer"), liters: num("liters"), price: num("price"), full: $("full").value === "yes", missed: $("missed").checked, note: val("note") };
    const v = A.validateFill(f, data.fills, data.settings);
    $("fillError").textContent = U.bidi(v.errors.join("\n"));
    if (v.errors.length) return;
    if (v.warnings.length && !(await ask(v.warnings.join("\n") + "\n\nهل تريد الحفظ رغم ذلك؟", "حفظ رغم ذلك"))) return;
    const id = editFill; // نتذكره لأن النموذج سيُفرّغ
    if (await commit((d) => { d.fills = d.fills.filter((x) => x.id !== f.id).concat(f); }, id ? "تم حفظ التعديل" : "تم حفظ التعبئة")) { resetFill(); render(); }
  });
  $("fillCancel").addEventListener("click", () => { resetFill(); render(); });
  ["liters", "price"].forEach((id) => $(id).addEventListener("input", updateFillTotal));

  function resetTrip() {
    editTrip = null; newTripId = U.uid(); $("tripForm").reset(); $("tDate").value = U.localDate(); $("tripError").textContent = "";
    $("tripTitle").textContent = "تسجيل رحلة"; $("tripSave").textContent = "حفظ الرحلة"; $("tripCancel").hidden = true;
  }
  function startEditTrip(t) {
    resetTrip(); editTrip = t.id;
    const set = (id, v) => ($(id).value = v == null ? "" : v);
    set("tDate", t.date); set("tName", t.name); set("tKm", t.km); set("tType", t.type); set("tStart", t.startOdo); set("tEnd", t.endOdo); set("tMin", t.minutes); set("tFrom", t.from); set("tTo", t.to); set("tRoad", t.road); set("tL100", t.lPer100);
    $("tripTitle").textContent = U.bidi("تعديل رحلة " + t.date); $("tripSave").textContent = "حفظ التعديل"; $("tripCancel").hidden = false;
    $("tripForm").scrollIntoView();
  }
  $("tripForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const a = optNum("tStart"), b = optNum("tEnd"), minutes = optNum("tMin"), l = optNum("tL100"), errors = [];
    let km = optNum("tKm");
    const date = val("tDate");
    if (!U.isDate(date) || date > U.localDate()) errors.push("اختر تاريخًا صحيحًا ليس في المستقبل.");
    if ((a == null) !== (b == null)) errors.push("أدخل عداد البداية والنهاية معًا أو اتركهما فارغين.");
    else if (a != null) { // العداد أدق من المسافة المكتوبة
      if (!(b > a)) errors.push("عداد النهاية يجب أن يكون أكبر من البداية.");
      else { const d = +(b - a).toFixed(1); if (km > 0 && Math.abs(km - d) > 1) errors.push("المسافة المكتوبة لا تطابق فرق العداد (" + d + " كم). صحّح أحدهما."); km = d; }
    }
    if (!errors.length && !(km > 0)) errors.push("أدخل مسافة صحيحة أو قراءتي العداد.");
    if (minutes != null && !(minutes > 0)) errors.push("مدة الرحلة غير صحيحة.");
    else if (minutes && km > 0 && km / (minutes / 60) > 250) errors.push("السرعة الناتجة غير منطقية. راجع المسافة والمدة.");
    if (l != null && !(l >= 2 && l <= 40)) errors.push("قراءة لتر/100كم يجب أن تكون بين 2 و40.");
    $("tripError").textContent = errors.join("\n");
    if (errors.length) return;
    const old = data.trips.find((x) => x.id === editTrip);
    const t = { id: editTrip || newTripId, date, name: val("tName"), km, startOdo: a, endOdo: b, minutes, lPer100: l, type: $("tType").value, from: val("tFrom"), to: val("tTo"), road: val("tRoad"), source: old ? old.source : "manual" };
    if (await commit((d) => { d.trips = d.trips.filter((x) => x.id !== t.id).concat(t); }, editTrip ? "تم حفظ التعديل" : "تم حفظ الرحلة")) resetTrip();
  });
  $("tripCancel").addEventListener("click", resetTrip);

  let newServId;
  function resetServ() {
    editServ = null; newServId = U.uid(); $("servForm").reset(); $("mDate").value = U.localDate(); $("servError").textContent = "";
    $("servTitle").textContent = "تسجيل صيانة"; $("servSave").textContent = "حفظ الصيانة"; $("servCancel").hidden = true;
  }
  function startServ({ type, last }) { // نعيد استخدام الموعد الذي حددته أنت آخر مرة لهذا البند
    if (tab !== "maint") openTab("maint");
    resetServ();
    $("mType").value = type; $("mKm").value = (last && last.nextKm) || ""; $("mMonths").value = (last && last.nextMonths) || ""; if (type === "other" && last) $("mNote").value = last.note;
    $("servForm").scrollIntoView(); $("mOdo").focus();
  }
  function startEditServ(m) {
    resetServ(); editServ = m.id;
    $("mType").value = m.type; $("mDate").value = m.date; $("mOdo").value = m.odometer; $("mCost").value = m.cost ?? ""; $("mKm").value = m.nextKm ?? ""; $("mMonths").value = m.nextMonths ?? ""; $("mNote").value = m.note;
    $("servTitle").textContent = U.bidi("تعديل " + servName(m.type) + "، " + m.date); $("servSave").textContent = "حفظ التعديل"; $("servCancel").hidden = false;
    $("servForm").scrollIntoView();
  }
  $("servForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const m = { id: editServ || newServId, type: $("mType").value, date: val("mDate"), odometer: num("mOdo"), cost: optNum("mCost"), nextKm: optNum("mKm"), nextMonths: optNum("mMonths"), note: val("mNote") }, errors = [];
    if (!U.isDate(m.date) || m.date > U.localDate()) errors.push("اختر تاريخًا صحيحًا ليس في المستقبل.");
    if (!(m.odometer > 0)) errors.push("أدخل قراءة عداد صحيحة.");
    if (m.cost != null && !(m.cost >= 0)) errors.push("التكلفة غير صحيحة.");
    if (m.nextKm != null && !(m.nextKm >= 100 && m.nextKm <= 300000)) errors.push("مسافة الموعد القادم يجب أن تكون بين 100 و300,000 كم.");
    if (m.nextMonths != null && !(Number.isInteger(m.nextMonths) && m.nextMonths >= 1 && m.nextMonths <= 120)) errors.push("مدة الموعد القادم بالأشهر يجب أن تكون عددًا صحيحًا بين 1 و120.");
    $("servError").textContent = errors.join("\n");
    if (errors.length) return;
    if (!m.cost) m.cost = null;
    const max = I.currentOdo({ ...data, maintenance: data.maintenance.filter((x) => x.id !== m.id) });
    if (max && m.odometer - max.value > 5000 && !(await ask("هذه القراءة أعلى من آخر قراءة معروفة بـ" + U.fmt(m.odometer - max.value) + " كم. هل هي صحيحة؟", "نعم، احفظ"))) return;
    if (await commit((d) => { d.maintenance = d.maintenance.filter((x) => x.id !== m.id).concat(m); }, editServ ? "تم حفظ التعديل" : "تم حفظ الصيانة")) resetServ();
  });
  $("servCancel").addEventListener("click", resetServ);

  // ---------- تحديث العداد ----------
  $("odoBtn").addEventListener("click", () => { const o = I.currentOdo(data); $("odoNow").value = ""; $("odoNow").placeholder = o ? "آخر قراءة: " + U.fmt(o.value) : "مثال 85000"; $("odoError").textContent = ""; $("odoDlg").showModal(); });
  $("odoClose").addEventListener("click", () => $("odoDlg").close());
  $("odoForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    // نقارن بالسجلات فقط، فتستطيع تصحيح قراءة كتبتها هنا بالخطأ
    const value = num("odoNow"), logged = I.currentOdo({ ...data, settings: { ...data.settings, odo: null } });
    const err = !(value > 0) ? "أدخل قراءة عداد صحيحة." : logged && value < logged.value ? "القراءة أقل من آخر سجل لك (" + U.fmt(logged.value) + " كم)." : "";
    $("odoError").textContent = err;
    if (err) return;
    $("odoDlg").close();
    if (logged && value - logged.value > 5000 && !(await ask("هذه القراءة أعلى من آخر سجل بـ" + U.fmt(value - logged.value) + " كم. هل هي صحيحة؟", "نعم، احفظ"))) return;
    commit((d) => (d.settings.odo = { value, date: U.localDate() }), "تم تحديث العداد", { undo: true });
  });

  $("expForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const x = { id: U.uid(), name: val("eName"), date: val("eDate"), odometer: num("eOdo") };
    const err = !x.name ? "اكتب ما الذي غيّرته." : !U.isDate(x.date) || x.date > U.localDate() ? "اختر تاريخًا صحيحًا ليس في المستقبل." : !(x.odometer > 0) ? "أدخل قراءة عداد صحيحة."
      : data.experiments.some((y) => y.odometer === x.odometer) ? "توجد تجربة أخرى عند العداد نفسه. غيّر شيئًا واحدًا في كل مرة." : "";
    $("expError").textContent = err;
    if (!err && await commit((d) => { d.experiments.push(x); d.experiments.sort((a, b) => a.odometer - b.odometer); }, "بدأ القياس")) { $("expForm").reset(); $("eDate").value = U.localDate(); }
  });

  $("setForm").addEventListener("input", () => (setDirty = true));
  $("setForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const tank = num("sTank"), ok = tank >= 20 && tank <= 200 && val("sName") && val("sCur");
    $("setError").textContent = ok ? "" : "أدخل الاسم والعملة، وسعة خزان بين 20 و200 لتر.";
    if (ok && await commit((d) => Object.assign(d.settings, { carName: val("sName"), carYear: val("sYear"), engine: $("sEngine").value, tankLiters: tank, currency: val("sCur"), color: $("sColor").value, look: $("sLook").value }), "تم حفظ الإعدادات")) setDirty = false;
  });

  // ---------- التصدير والاستيراد ----------
  // يرجع true إذا سُلّم الملف للمستخدم فعلًا
  async function saveFile(name, content, type) {
    const blob = new Blob(Array.isArray(content) ? content : [content], { type });
    if (hosted) {
      if (!downloads) { toast("التنزيل غير متاح هنا. افتح الموقع من Safari وأنت مسجل الدخول."); return false; }
      try { await downloads.save({ filename: name, data: blob }); toast("تم تجهيز الملف: " + name); return true; } catch (e) {
        toast(e && e.code === "declined" ? "أُلغي التنزيل." : e && e.code === "host_unavailable" ? "التطبيق لا يدعم التنزيل. افتح الموقع من Safari." : "تعذر تنزيل الملف. حاول مرة أخرى.");
        return false;
      }
    }
    const url = URL.createObjectURL(blob), a = h("a", { href: url, download: name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    return true;
  }
  async function exportJson() {
    if (realData) return toast("أنهِ عرض البيانات التوضيحية أولًا.");
    const copy = JSON.parse(JSON.stringify(data));
    copy.settings.lastExport = U.localDate();
    if (await saveFile("fuel-guard-" + U.localDate() + ".json", JSON.stringify(copy, null, 2), "application/json"))
      commit((d) => (d.settings.lastExport = U.localDate()), "تأكد من وجود ملف النسخة، ثم انقله لمكان آمن.");
  }
  $("exportBtn").addEventListener("click", exportJson);
  $("importBtn").addEventListener("click", () => (realData ? toast("أنهِ عرض البيانات التوضيحية أولًا.") : $("importFile").click()));
  $("importFile").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const r = local.parseImport(await file.text());
    e.target.value = "";
    if (!r.ok) return toast(r.error);
    const m = local.merge(data, r.data);
    const f = r.data, msg = "في الملف: التعبئات " + f.fills.length + "، الرحلات " + f.trips.length + "، الصيانة " + f.maintenance.length + "، التجارب " + f.experiments.length + ".\n"
      + "سجلات جديدة ستُضاف: " + m.added + "\nسجلات موجودة لن تتغير: " + m.ignored + (r.skipped ? "\nسجلات غير صالحة لن تُستورد: " + r.skipped : "");
    // إذا كان الجهاز فارغًا نأخذ إعدادات النسخة أيضًا
    const fresh = !data.fills.length && !data.trips.length && !data.experiments.length && !data.maintenance.length;
    const answer = await ask(msg + (fresh ? "" : "\n\n«إضافة الجديد» تُبقي سجلاتك وتضيف الناقص. «استبدال الكل» ترجع كل شيء إلى ما في الملف، بعد حفظ نسخة من سجلاتك الحالية."), fresh ? "استعادة" : "إضافة الجديد", false, fresh ? "" : "استبدال الكل");
    if (!answer) return;
    const whole = r.hasSettings ? r.data : { ...r.data, settings: data.settings }; // ملف قديم بلا إعدادات: نُبقي إعداداتك
    if (await commit((d) => Object.assign(d, fresh || answer === "alt" ? whole : m.data), fresh || answer === "alt" ? "تمت الاستعادة" : "تم الاستيراد", { backup: true, undo: true })) { resetFill(); resetTrip(); resetServ(); render(); }
  });

  function csv(name, head, rows) {
    // الفاصلة العليا تمنع Excel من تنفيذ نص يبدأ بـ = كمعادلة، وBOM يجعل العربية سليمة
    const cell = (v) => { let s = String(v == null ? "" : v); if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    saveFile(name, "\ufeff" + [head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n"), "text/csv;charset=utf-8");
  }
  const r3 = (n) => (n == null ? "" : +n.toFixed(3));
  $("csvFills").addEventListener("click", () => {
    const s = A.summary(data), by = Object.fromEntries(s.segments.map((g) => [g.id, g]));
    csv("fuel-guard-fills.csv", ["التاريخ", "العداد", "اللترات", "سعر اللتر", "التكلفة", "ممتلئ", "كم/لتر", "التكلفة لكل كم", "الحالة", "ملاحظة"],
      periodData(s).fills.map((f) => { const g = by[f.id]; return [f.date, f.odometer, f.liters, f.price, r3(f.liters * f.price), f.full ? "نعم" : "لا", g ? r3(g.kmpl) : "", g ? r3(g.costKm) : "", g ? STATUS[g.status] : "", f.note]; }));
  });
  $("csvTrips").addEventListener("click", () => {
    const s = A.summary(data);
    csv("fuel-guard-trips.csv", ["التاريخ", "الرحلة", "من", "إلى", "الخط", "النوع", "كم", "الدقائق", "اللترات", "التكلفة", "المصدر"],
      periodData(s).trips.map((t) => { const c = A.tripCost(t, s.kmpl, data.fills); return [t.date, t.name, t.from, t.to, t.road, TYPES[t.type], t.km, t.minutes, r3(c.liters), r3(c.cost), c.measured ? "قراءة السيارة" : c.liters ? "تقديري" : "لا يوجد متوسط"]; }));
  });
  $("printBtn").hidden = hosted; // الطباعة المباشرة ممنوعة داخل claude.ai، وملف PDF يغني عنها
  window.addEventListener("beforeprint", () => document.querySelectorAll("#tab-reports details").forEach((d) => (d.open = true)));
  document.querySelectorAll("[data-exp]").forEach((b) => b.addEventListener("click", () => { const o = I.currentOdo(data); $("eName").value = b.dataset.exp; if (o && !val("eOdo")) $("eOdo").value = o.value; $("eOdo").focus(); }));
  $("printBtn").addEventListener("click", () => window.print());
  $("pdfBtn").addEventListener("click", () => exportPdf().catch(() => toast("تعذر إنشاء ملف PDF.")));

  $("xlsxBtn").addEventListener("click", () => exportXlsx().catch(() => toast("تعذر إنشاء ملف Excel.")));

  $("wipeBtn").addEventListener("click", async () => {
    if (realData) return toast("أنهِ عرض البيانات التوضيحية أولًا.");
    if (await ask("مسح كل التعبئات والرحلات والصيانة والتجارب؟ ستبقى نسخة تلقائية يمكنك استعادتها.", "مسح الكل", true)) {
      if (await commit((d) => { d.fills = []; d.trips = []; d.experiments = []; d.maintenance = []; d.settings.odo = null; }, "تم المسح", { backup: true, undo: true })) { resetFill(); resetTrip(); resetServ(); }
    }
  });

  // ---------- بيانات توضيحية: في الذاكرة فقط ----------
  function demoData() {
    const d = S.defaults(), eff = [11.8, 12.1, 11.6, 12.0, 11.9, 9.6, 11.7, 12.2, 12.0, 11.8];
    let odo = 85000;
    const add = (days, liters, full) => d.fills.push({ id: U.uid(), date: U.daysAgo(days), odometer: odo, liters, price: 2.18, full, missed: false, note: "" });
    add(120, 45, true);
    eff.forEach((k, i) => {
      const km = 430 + ((i * 53) % 120), liters = +(km / k).toFixed(2), day = 120 - (i + 1) * 11;
      if (i === 3) { odo += 200; add(day + 5, 15, false); odo += km - 200; add(day, +(liters - 15).toFixed(2), true); }
      else { odo += km; add(day, liters, true); }
    });
    [["الدوام", 24, "city", 48, 9.6, "العليا", "المطار", "طريق المطار"], ["سفر", 390, "highway", 215, 6.9, "الرياض", "الدمام", "طريق الدمام السريع"], ["تسوق", 14, "city", 35, null, "العليا", "النخيل", "الدائري الشمالي"], ["الدوام", 24, "city", 55, 10.1, "العليا", "المطار", "طريق المطار"]].forEach(([name, km, type, minutes, lPer100, from, to, road], i) =>
      d.trips.push({ id: U.uid(), from, to, road, date: U.daysAgo(40 - i * 9), name, km, startOdo: null, endOdo: null, minutes, lPer100, type, source: "manual" }));
    const serv = (type, days, back, cost, nextKm, nextMonths) => d.maintenance.push({ id: U.uid(), type, date: U.daysAgo(days), odometer: odo - back, cost, nextKm, nextMonths, note: "مثال وهمي" });
    serv("oil", 100, 4600, 220, 5000, 6); serv("oilFilter", 100, 4600, 40, 5000, 6); serv("airFilter", 60, 2600, 90, 20000, null); serv("tirePressure", 45, 1900, null, null, 1);
    d.settings.odo = { value: odo + 190, date: U.localDate() }; d.settings.engine = "na";
    d.experiments.push({ id: U.uid(), name: "ضبط ضغط الإطارات", date: d.fills[7].date, odometer: d.fills[7].odometer });
    return d;
  }
  const startDemo = () => {
    if (realData || saving) return;
    hideToast(); // حتى لا ينتقل زر "تراجع" بين البيانات الحقيقية والوهمية
    realData = data; data = demoData(); resetFill(); resetTrip(); resetServ(); clearCalc(); openTab("dash");
  };
  ["demoBtn", "demoBtn2", "demoBtn3"].forEach((id) => $(id).addEventListener("click", startDemo));
  function endDemo() { hideToast(); if (saving) return; data = realData; realData = null; resetFill(); resetTrip(); resetServ(); clearCalc(); openTab("home"); }
  const clearCalc = () => ["cEff", "rEff", "cPrice"].forEach((id) => ($(id).value = ""));

  // ---------- محاكاة OBD ----------
  let obdTimer = null;
  $("obdBtn").addEventListener("click", async () => {
    if (obdTimer) { clearInterval(obdTimer); obdTimer = null; $("obdBtn").textContent = "تشغيل محاكاة"; return; }
    const link = O.createSimulator(), session = O.createSession();
    let t = 0;
    await link.connect();
    $("obdOut").hidden = $("obdNote").hidden = false; $("obdBtn").textContent = "إيقاف المحاكاة";
    const tick = async () => {
      const r = {};
      for (const cmd of ["010D", "010C", "0110"]) { const p = O.parseResponse(await link.request(cmd)); if (p) r[p.key] = p.value; }
      const rate = session.add({ t: t++, speed: r.speed, maf: r.maf }), x = session.result();
      fill("obdOut", stat("السرعة (وهمية)", U.fmt(r.speed) + " كم/س"), stat("دوران المحرك (وهمي)", U.fmt(r.rpm)),
        stat("معدل الوقود (وهمي)", U.fmt(rate, 1) + " لتر/ساعة"), stat("مسافة المحاكاة", U.fmt(x.km, 2) + " كم", x.lPer100 ? U.fmt(x.lPer100, 1) + " لتر/100كم" : null));
    };
    obdTimer = setInterval(tick, 1000); tick();
  });

  // ---------- التنقل ----------
  document.addEventListener("click", (e) => {
    const b = e.target.closest("[data-tab]");
    if (b) { if ($("more").open) $("more").close(); openTab(b.dataset.tab); }
  });
  $("moreBtn").addEventListener("click", () => $("more").showModal());
  $("more").addEventListener("click", (e) => { if (e.target === $("more") || e.target.id === "moreClose") $("more").close(); });
  window.addEventListener("hashchange", () => { const n = location.hash.slice(1) || "home"; if (n !== tab) openTab(n); });
  $("tab-calc").addEventListener("input", calculate);
  ["period", "cmpA", "cmpB"].forEach((id) => $(id).addEventListener("change", render));
  document.querySelectorAll(".seg").forEach((g) => g.addEventListener("click", (e) => { const b = e.target.closest("[data-v]"); if (b) { ui[g.id === "viewBtns" ? "view" : g.id] = b.dataset.v; render(); } }));
  // سحب السيارة بالإصبع يغيّر زاوية العرض
  let dragX = null;
  $("carView").addEventListener("pointerdown", (e) => (dragX = e.clientX));
  window.addEventListener("pointerup", (e) => {
    if (dragX == null) return;
    const dx = e.clientX - dragX, v = ["front", "side", "rear"]; dragX = null;
    if (Math.abs(dx) > 40) { ui.view = v[(v.indexOf(ui.view) + (dx > 0 ? 1 : 2)) % 3]; render(); }
  });
  window.addEventListener("pointercancel", () => (dragX = null));
  const redraw = () => { if (["dash", "analysis", "reports", "advice"].includes(tab)) render(); };
  let resizeTimer, lastWidth = window.innerWidth;
  window.addEventListener("resize", () => { if (window.innerWidth === lastWidth) return; lastWidth = window.innerWidth; clearTimeout(resizeTimer); resizeTimer = setTimeout(redraw, 150); });

  // عند نشر نسخة جديدة والموقع مفتوح: نحتفظ بالصفحة وبما كتبته في النماذج
  const FIELDS = [...document.querySelectorAll("#fillForm,#tripForm,#servForm,#expForm,#tab-calc")].flatMap((f) => [...f.querySelectorAll("input,select")]);
  const hot = window.claude && window.claude.hot;
  let kept = null;
  function restore() {
    if (!kept || phase !== "ready") return;
    const k = kept; kept = null;
    if (k.editFill && data.fills.some((f) => f.id === k.editFill)) startEditFill(data.fills.find((f) => f.id === k.editFill));
    if (k.editTrip && data.trips.some((t) => t.id === k.editTrip)) startEditTrip(data.trips.find((t) => t.id === k.editTrip));
    if (k.editServ && data.maintenance.some((m) => m.id === k.editServ)) startEditServ(data.maintenance.find((m) => m.id === k.editServ));
    Object.entries(k.fields || {}).forEach(([id, v]) => { const n = $(id); if (n) n.type === "checkbox" ? (n.checked = v) : (n.value = v); });
    openTab(k.tab);
  }
  if (hot) {
    hot.snapshot(() => ({ tab, editFill, editTrip, editServ, fields: Object.fromEntries(FIELDS.map((n) => [n.id, n.type === "checkbox" ? n.checked : n.value])) }));
    hot.ready((d) => { if (d && d.tab) { kept = d; restore(); } });
  }

  // ---------- التشغيل ----------
  $("whereText").textContent = hosted
    ? "سجلاتك محفوظة في قاعدة بيانات خاصة بحسابك، وتظهر في كل جهاز تسجل الدخول منه. نأخذ نسخة تلقائية كل يوم استخدام، ومع ذلك صدّر نسخة كل شهر."
    : "بياناتك محفوظة داخل هذا المتصفح فقط ولا تُرسل لأي جهة. مسح بيانات المتصفح أو فقدان الجهاز يحذفها، لذلك صدّر نسخة كل شهر.";
  fill("mType", Object.keys(I.TYPES).map((t) => option(t, servName(t))));
  fill("sColor", Object.entries(CAR.COLORS).map(([k, c]) => option(k, c[0])));
  resetFill(); resetTrip(); resetServ(); $("eDate").value = U.localDate();
  openTab(location.hash.slice(1) || "home");

  async function bootCloud() {
    const say = (t) => ($("loadingText").textContent = t);
    const slow = setTimeout(() => say("التحميل أبطأ من المعتاد. تحقق من الإنترنت، وما زلنا نحاول."), 10000);
    const block = (t) => { clearTimeout(slow); phase = "blocked"; store = loadingStore; $("spinner").hidden = true; say(t); render(); };
    const use = (n) => (window.claude && window.claude.use ? window.claude.use(n).catch(() => null) : Promise.resolve(null));
    use("downloads").then((d) => (downloads = d));
    const [db, user] = await Promise.all([use("db"), use("user")]);
    const uid = user && (await user.id());
    if (!db || !uid) return block("تعذر الوصول إلى سجلاتك. سجّل الدخول إلى حسابك في claude.ai ثم أعد فتح الرابط.");
    const remote = cloud.create({
      db, uid,
      onChange: (fresh, info) => {
        clearTimeout(slow);
        stale = !info.confirmed;
        if (info.skipped) notice = { text: "سجلات غير صالحة لم تُعرض، عددها: " + info.skipped + ". لم نحذفها.", error: true };
        const first = phase === "loading";
        phase = "ready"; store = remote;
        if (realData) realData = fresh; else data = fresh;
        render();
        if (first) { renderBackups(); restore(); }
      },
      onLost: () => {
        if (phase === "loading") return block("تعذر الوصول إلى قاعدة البيانات. أعد فتح الموقع بعد قليل.");
        stale = true; notice = { text: "انقطع الاتصال بقاعدة البيانات. لن يُحفظ أي تغيير حتى تعيد فتح الموقع.", error: true }; render();
      },
    });
    remote.start();
  }
  if (hosted) bootCloud();
  else {
    // إذا عدّلت البيانات في نافذة أخرى نحدّث هذه النافذة
    window.addEventListener("storage", (e) => { if (e.key === S.KEY) { const fresh = local.load().data; if (realData) realData = fresh; else data = fresh; render(); } });
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
    if ("serviceWorker" in navigator && location.protocol.startsWith("http") && document.querySelector('link[rel="manifest"]')) navigator.serviceWorker.register("sw.js").catch(() => {});
  }
})();
