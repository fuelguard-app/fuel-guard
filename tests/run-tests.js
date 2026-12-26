/* اختبارات آلية للمعادلات والحفظ. التشغيل: node tests/run-tests.js */
const assert = require("node:assert/strict");
["utils", "storage", "analysis", "insights", "obd", "cloud", "xlsx", "car"].forEach((f) => require("../js/" + f + ".js"));
const { utils: U, storage: S, analysis: A, obd: O, cloud: K, insights: I, xlsx: X, car: C } = globalThis.FG;
let n = 0;
const test = (name, fn) => { fn(); n++; console.log("✓ " + name); };
const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, a + " != " + b);
const day = (i) => U.localDate(new Date(2026, 0, 1 + i * 7));
const F = (odometer, liters, x = {}) => ({ id: "f" + odometer, date: day((odometer - 85000) / 500 | 0), odometer, liters, price: 2, full: true, missed: false, ...x });
const memory = (init = {}) => { const m = { ...init }; return { m, getItem: (k) => (k in m ? m[k] : null), setItem: (k, v) => { m[k] = String(v); } }; };
// سلسلة تعبئات كاملة كل 500 كم بكفاءات محددة
const series = (ks) => [F(85000, 40)].concat(ks.map((k, i) => F(85500 + i * 500, 500 / k)));

test("الأرقام العربية والفواصل", () => {
  assert.equal(U.parseNum("٣٥٫٥"), 35.5); assert.equal(U.parseNum("85,000"), 85000);
  assert.equal(U.parseNum("2,18"), 2.18); assert.equal(U.parseNum("٨٥٬٠٠٠"), 85000);
  ["", "abc", "-5", "1e5", "1.2.3"].forEach((x) => assert.ok(Number.isNaN(U.parseNum(x))));
});
test("تاريخ غير حقيقي مرفوض", () => { assert.ok(!U.isDate("2026-02-30")); assert.ok(U.isDate("2028-02-29")); });
test("تكلفة 100 كم الصحيحة (كانت مضخمة)", () => {
  const s = A.summary({ fills: [85000, 85500, 86000].map((o) => F(o, 40, { price: 2.18 })) });
  near(s.cost100, 17.44); near(s.costKm, 0.1744); near(s.kmpl, 12.5); assert.equal(s.distance, 1000);
});
test("التعبئة الجزئية تدخل في الحساب", () => {
  const seg = A.buildSegments([F(85000, 40), F(85300, 20, { full: false }), F(85600, 30)]);
  assert.equal(seg.length, 1); near(seg[0].kmpl, 12); near(seg[0].cost, 100);
});
test("جزئية قبل أول ممتلئ لا تُحسب", () => assert.equal(A.buildSegments([F(85000, 10, { full: false }), F(85500, 40)]).length, 0));
test("التعبئة المنسية تقطع الفترة", () => {
  const seg = A.buildSegments([F(85000, 40), F(86000, 40, { missed: true }), F(86500, 40)]);
  assert.equal(seg.length, 1); assert.equal(seg[0].km, 500);
});
test("اكتشاف انخفاض وارتفاع غير طبيعي", () => {
  const st = (k) => A.buildSegments(series([12, 12.2, 11.9, 12.1, k])).pop().status;
  assert.equal(st(9.5), "low"); assert.equal(st(14.5), "high"); assert.equal(st(11.7), "normal");
});
test("لا حكم قبل 3 فترات سابقة", () => assert.equal(A.buildSegments(series([12, 12, 6])).pop().status, "learning"));
test("بيانات متذبذبة لا تطلق إنذارًا كاذبًا", () => assert.equal(A.buildSegments(series([10, 14, 11, 13, 10.4])).pop().status, "normal"));
test("قراءة مستحيلة تُستبعد من المتوسط وتُعلن", () => {
  const s = A.summary({ fills: series([12, 12, 50]) }); near(s.kmpl, 12); assert.equal(s.excluded, 1); assert.equal(s.last.status, "suspect");
});
test("الاتجاه التدريجي", () => {
  assert.equal(A.summary({ fills: series([12, 12, 12, 11.2, 11, 11]) }).trend.direction, "down");
  assert.equal(A.summary({ fills: series([12, 12, 12]) }).trend, null);
});
test("التجربة: لا نتيجة دون قياس كافٍ", () => {
  const e = { id: "e", odometer: 86500 };
  assert.equal(A.evaluateExperiment(e, [e], A.buildSegments(series([12, 12, 12, 14, 14]))).ready, false);
  const ok = A.evaluateExperiment(e, [e], A.buildSegments(series([12, 12.1, 12, 14, 14, 14.1])));
  assert.equal(ok.verdict, "better"); assert.ok(ok.litersDiff > 0);
  assert.equal(A.evaluateExperiment(e, [e], A.buildSegments(series([12, 12.1, 12, 12.2, 12.1, 12.3]))).verdict, "unclear");
});
test("التحقق من الإدخال", () => {
  const fills = [F(85000, 40), F(86000, 40)], set = { tankLiters: 62 };
  const v = (f) => A.validateFill({ id: "new", price: 2, liters: 40, ...f }, fills, set, "2026-06-01");
  assert.equal(v({ odometer: 85000, date: day(1) }).errors.length, 1);
  assert.equal(v({ odometer: 85500, date: day(1) }).errors.length, 0); // تعبئة منسية بين تعبئتين
  assert.ok(v({ odometer: 85500, date: "2026-05-01" }).errors.length);
  assert.ok(v({ odometer: 87000, date: "2027-01-01" }).errors.length);
  assert.equal(v({ odometer: 86500, date: "2026-02-01", liters: 80 }).warnings.length, 1);
});
test("تكلفة الرحلة: قراءة السيارة تسبق التقدير", () => {
  const t = { date: day(1), km: 100, minutes: 60 };
  near(A.tripCost({ ...t, lPer100: 7 }, 12.5, [F(85000, 40)]).cost, 14);
  const e = A.tripCost(t, 12.5, [F(85000, 40)]); near(e.liters, 8); assert.equal(e.measured, false);
});
test("التوصيات تعمل بلا بيانات وبيانات كاملة", () => {
  const d = S.defaults(); assert.ok(A.recommendations(d).length);
  d.fills = series([12, 12, 12, 12, 9]); assert.ok(A.recommendations(d).some((r) => r.level === "serious"));
});
test("نقل بيانات النسخة القديمة دون حذفها", () => {
  const old = JSON.stringify([{ date: "2026-01-01", odometer: 85000, liters: 40, price: 2.18, full: "yes" }, { date: "2026-01-08", odometer: 85500, liters: 20, price: 2.18, full: "no" }]);
  const b = memory({ fuelData: old }), r = S.create(b).load();
  assert.equal(r.data.fills.length, 2); assert.equal(r.data.fills[1].full, false); assert.equal(b.m.fuelData, old); assert.ok(b.m[S.KEY]);
});
test("الحفظ ثم التحميل يعيد البيانات نفسها", () => {
  const b = memory(), d = S.defaults(); d.fills = [{ ...F(85000, 40), note: "" }];
  assert.ok(S.create(b).save(d).ok); assert.deepEqual(S.create(b).load().data, d);
});
test("استعادة النسخة الاحتياطية عند التلف", () => {
  const b = memory(), st = S.create(b), d = S.defaults(); d.fills = [F(85000, 40)];
  st.save(d); st.save(d); b.m[S.KEY] = "{broken";
  const r = S.create(b).load(); assert.equal(r.data.fills.length, 1); assert.ok(r.error); assert.equal(b.m[S.CORRUPT], "{broken");
});
test("فشل الحفظ يُعلن ولا يُخفى", () => {
  const r = S.create({ getItem: () => null, setItem: () => { throw new Error("quota"); } }).save(S.defaults());
  assert.equal(r.ok, false);
});
test("بيانات من إصدار أحدث لا تُستبدل", () => {
  const raw = JSON.stringify({ version: 99, fills: [] }), b = memory({ [S.KEY]: raw }), st = S.create(b);
  st.load(); assert.equal(st.save(S.defaults()).ok, false); assert.equal(b.m[S.KEY], raw);
});
test("الاستيراد: رفض الملفات الخاطئة، والدمج دون تكرار", () => {
  const st = S.create(memory()); assert.ok(!st.parseImport("x").ok); assert.ok(!st.parseImport('{"a":1}').ok);
  const cur = S.defaults(), inc = S.defaults(); cur.fills = [F(85000, 40)]; inc.fills = [F(85000, 99), F(85500, 40)];
  const m = st.merge(cur, inc); assert.equal(m.added, 1); assert.equal(m.data.fills[0].liters, 40);
});
test("OBD: فك الردود القياسية", () => {
  near(O.parseResponse("41 0C 1A F8").value, 1726); near(O.parseResponse("410D3C\r\r>").value, 60);
  near(O.parseResponse("41 10 01 F4").value, 5); near(O.parseResponse("41 5E 00 64").value, 5);
  assert.equal(O.parseResponse("NO DATA"), null); assert.equal(O.parseResponse("41 0C 1A"), null);
});
test("OBD: حساب الرحلة وتجاهل الانقطاع", () => {
  const s = O.createSession(); for (let t = 0; t <= 3600; t++) s.add({ t, speed: 100, fuelRate: 7 });
  s.add({ t: 9999, speed: 100, fuelRate: 7 });
  const r = s.result(); near(r.km, 100, 1e-4); near(r.lPer100, 7, 1e-4);
});
test("الفرق والتطبيق: يمس السجل المتغير فقط", () => {
  const a = S.defaults(), b = S.defaults(), x = F(85000, 40), y = F(85500, 40), z = F(86000, 40);
  a.fills = [x, y]; b.fills = [{ ...x, liters: 41 }];
  const ops = S.diff(a, b); assert.equal(ops.length, 2);
  const other = S.defaults(); other.fills = [x, y, z]; // z أُضيف من جهاز آخر
  assert.deepEqual(S.apply(other, ops).fills.map((f) => [f.id, f.liters]), [["f85000", 41], ["f86000", 40]]);
});

const D = (x) => ({ ...S.defaults(), ...x, settings: { ...S.defaults().settings, ...(x.settings || {}) } });
const MT = (x) => ({ id: "m" + Math.random().toString(36).slice(2), type: "oil", date: "2026-01-01", odometer: 85000, cost: 200, nextKm: null, nextMonths: null, note: "", ...x });
test("بيانات الإصدار 2 تُقرأ كاملة بعد الترقية", () => {
  const v2 = { app: "fuel-guard", version: 2, fills: [F(85000, 40)], trips: [{ id: "t1", date: day(1), name: "x", km: 10, type: "city" }], experiments: [], settings: { carName: "Mazda 6", carYear: "2021", engine: "na", tankLiters: 62, currency: "ريال", lastExport: "" } };
  const b = memory({ [S.KEY]: JSON.stringify(v2) }), r = S.create(b).load();
  assert.ok(!r.notice); assert.equal(r.data.fills.length, 1); assert.equal(r.data.trips[0].from, ""); assert.deepEqual(r.data.maintenance, []); assert.equal(r.data.settings.engine, "na"); assert.equal(b.m[S.KEY], JSON.stringify(v2));
});
test("مؤشر الوقود: تقدير صحيح، ومجهول عند نقص البيانات", () => {
  const L = (x, k = 12) => I.fuelLevel(D(x), k);
  assert.equal(L({ fills: [] }).known, false); assert.equal(L({ fills: [F(85000, 40)] }, null).known, false);
  near(L({ fills: [F(85000, 40)] }).percent, 100);
  near(L({ fills: [F(85000, 40)], settings: { odo: { value: 85240, date: day(1) } } }).liters, 42);
  near(L({ fills: [F(85000, 40), F(85240, 10, { full: false })] }).liters, 52);
  assert.equal(L({ fills: [F(85000, 40)], settings: { odo: { value: 87000, date: day(1) } } }).known, false);
  assert.equal(L({ fills: [F(85000, 40), F(85240, 10, { full: false, missed: true })] }).known, false);
});
test("التوزيع اليومي يساوي مجموع الفترات، والأيام غير المغطاة فارغة", () => {
  const seg = A.buildSegments(series([12, 12, 11])), d = I.daily(seg, "2025-12-25", "2026-02-10");
  near(d.reduce((s, x) => s + x.liters, 0), seg.reduce((s, x) => s + x.liters, 0)); assert.equal(d[0].liters, null); assert.equal(d.at(-1).km, null);
});
test("حدود الأشهر ونهاية فبراير", () => {
  assert.deepEqual(I.monthRange("2028-02"), { from: "2028-02-01", to: "2028-02-29" }); assert.equal(I.addMonths("2026-08-31", 6), "2027-02-28"); assert.equal(I.addDays("2026-12-31", 1), "2027-01-01");
});
test("مقارنة فترتين", () => {
  const d = D({ fills: series([10, 10, 12, 12]) }), seg = A.buildSegments(d.fills), r = I.compare(d, seg, { from: day(3), to: day(4) }, { from: day(1), to: day(2) });
  const k = r.find((x) => x.key === "kmpl"); near(k.a, 12); near(k.b, 10); assert.equal(k.tone, "good"); assert.equal(r.find((x) => x.key === "costKm").tone, "good");
  assert.equal(I.compare(d, seg, { from: day(3), to: day(4) }, { from: "2020-01-01", to: "2020-01-31" })[0].change, null);
});
test("تجميع الرحلات حسب الوجهة والخط", () => {
  const t = (x) => ({ date: day(0), km: 100, type: "highway", from: "الرياض", to: "الدمام", road: "طريق الدمام", lPer100: null, ...x });
  const g = I.groupTrips([t({}), t({ lPer100: 7 }), t({ from: "", to: "", road: "" })], "route", 12.5, [F(85000, 40)]);
  assert.equal(g[0].n, 2); near(g[0].cost, 16 + 14); assert.equal(g.at(-1).name, "غير محدد"); assert.equal(I.groupTrips([t({})], "city", null, [])[0].unknown, 1);
});
test("الصيانة: لا موعد دون تحديده، والتنبيه بالمسافة أو المدة أيهما أسبق", () => {
  const st = (m, odo = 85000, today = "2026-01-02") => I.maintenance(D({ maintenance: m, settings: { odo: { value: odo, date: today } } }), today).find((x) => x.type === "oil");
  assert.equal(st([]).state, "none"); assert.equal(st([MT({})]).state, "noplan");
  const p = [MT({ nextKm: 10000, nextMonths: 6 })];
  assert.equal(st(p, 90000).state, "ok"); assert.equal(st(p, 94500).state, "soon"); assert.equal(st(p, 95000).state, "overdue"); assert.equal(st(p, 86000, "2026-07-01").state, "overdue"); assert.equal(st(p, 86000, "2026-06-20").state, "soon");
  assert.equal(st([...p, MT({ date: "2026-05-01", odometer: 95100, nextKm: 10000 })], 95200, "2026-05-02").state, "ok");
});
test("تطبيق التغييرات والدمج يشملان الصيانة", () => {
  const a = D({}), b = D({ maintenance: [MT({ id: "m1" })] }); assert.deepEqual(S.apply(a, S.diff(a, b)), b);
  const m = S.create(memory()).merge(b, D({ maintenance: [MT({ id: "zz" }), MT({ id: "m2", type: "tires" })] })); assert.equal(m.data.maintenance.length, 2);
});
test("ملف Excel ورسوم السيارة تُنشأ", () => {
  const z = Buffer.concat(X.create([{ name: "تجربة", heads: ["أ", "ب"], rows: [["<x>&", 12.5], [null, 3]] }]));
  require("node:fs").writeFileSync(require("node:path").join(require("node:os").tmpdir(), "fg-test.xlsx"), z); assert.equal(z.readUInt32LE(0), 0x04034b50);
  Object.values(C.views).forEach((v) => assert.ok(!/undefined|NaN/.test(v())));
});

// قاعدة سحابية وهمية بنفس سلوك claude.ai الموثق، يشترك فيها أكثر من جهاز
test("صيانة: لكل عمل من «أخرى» موعده المستقل، وبلا موعد لا يظهر تنبيه", () => {
  const m = [MT({ type: "other", note: "بخاخات", nextKm: 5000 }), MT({ type: "other", note: "تظليل" }), MT({ type: "other", note: "سير", odometer: 85100, nextKm: 20000 })];
  const x = I.maintenance(D({ maintenance: m, settings: { odo: { value: 90100, date: "2026-02-01" } } }), "2026-02-01").filter((y) => y.type === "other");
  assert.deepEqual(x.map((y) => [y.last.note, y.state]), [["بخاخات", "overdue"], ["سير", "ok"]]);
});
test("صيانة: التكاليف مجمعة، والسجل بلا مبلغ لا يُفترض له رقم", () => {
  const c = I.serviceCosts([MT({ cost: 200 }), MT({ cost: 100 }), MT({ type: "battery", cost: 450 }), MT({ type: "tires", cost: null })]);
  assert.equal(c.total, 750); assert.equal(c.unknown, 1); assert.deepEqual(c.items[0], { type: "battery", n: 1, cost: 450, unknown: 0 });
});
test("رحلات: تكلفة قراءة السيارة مفصولة عن التقديرية", () => {
  const t = { date: day(1), km: 100 }, fills = [F(85000, 40)];
  const c = I.tripCosts([{ ...t, lPer100: 8 }, t], 10, fills); assert.equal(c.measured.cost, 16); assert.equal(c.estimated.cost, 20); assert.equal(c.unknown, 0);
  assert.equal(I.tripCosts([t], null, fills).unknown, 1);
});
test("آخر ثلاث فترات: الأحدث أولًا وبلا قراءات غير منطقية", () => {
  const s = A.buildSegments([F(85000, 40), F(85500, 40), F(86000, 41), F(86500, 2), F(87000, 42), F(87500, 43)]);
  assert.deepEqual(I.lastPeriods(s).map((x) => x.liters), [43, 42, 41]);
});
test("استعادة: ملف بلا إعدادات يُعرف حتى لا تضيع إعداداتك", () => {
  const st = S.create(memory()); assert.equal(st.parseImport(JSON.stringify([F(85000, 40)])).hasSettings, false); assert.equal(st.parseImport(JSON.stringify(D({ fills: [F(85000, 40)] }))).hasSettings, true);
});

function fakeDb(o = {}) {
  const docs = new Map(), subs = new Set(), st = { fail: 0, code: "unavailable", writes: 0 };
  const snap = (p) => ({ id: p.split("/").pop(), exists: docs.has(p), data: () => docs.get(p), metadata: { fromCache: !!o.cache } });
  const list = (p) => { const d = [...docs.keys()].filter((k) => k.startsWith(p + "/") && !k.slice(p.length + 1).includes("/")).map(snap); return { docs: d, metadata: { fromCache: !!o.cache } }; };
  const fire = () => subs.forEach((f) => f());
  const w = async (fn) => { st.writes++; if (st.fail > 0) { st.fail--; throw { code: st.code }; } fn(); fire(); };
  const sub = (read) => (next) => { const f = () => next(read()); subs.add(f); queueMicrotask(f); return () => subs.delete(f); };
  const doc = (p) => { assert.equal(p.split("/").length % 2, 0, p); return { get: async () => snap(p), set: (v) => w(() => docs.set(p, JSON.parse(JSON.stringify(v)))), delete: () => w(() => docs.delete(p)), onSnapshot: sub(() => snap(p)), collection: (c) => col(p + "/" + c) }; };
  const col = (p) => { assert.equal(p.split("/").length % 2, 1, p); return { doc: (i) => doc(p + "/" + i), get: async () => list(p), onSnapshot: sub(() => list(p)) }; };
  return { doc, collection: col, docs, st };
}
const tick = () => new Promise((r) => setTimeout(r, 5));
async function device(db, uid = "u_1") {
  const d = { data: null, info: null };
  d.store = K.create({ db, uid, timeout: 200, onLost() {}, onChange: (x, i) => { d.data = x; d.info = i; } });
  d.store.start(); await tick(); return d;
}
const plus = (d, ...f) => S.apply(d, f.map((x) => ({ kind: "fills", id: x.id, value: x })));
const testA = async (name, fn) => { await fn(); n++; console.log("✓ " + name); };

(async () => {
  await testA("سحابة: جهازان يضيفان معًا دون فقد", async () => {
    const db = fakeDb(), a = await device(db), b = await device(db), pa = a.data, pb = b.data;
    assert.ok((await a.store.save(pa, plus(pa, F(85000, 40)))).ok);
    assert.ok((await b.store.save(pb, plus(pb, F(85500, 40)))).ok); // b لم يكن يعرف تعبئة a
    await tick(); assert.equal(a.data.fills.length, 2); assert.deepEqual(a.data, b.data);
  });
  await testA("سحابة: بيانات كل مستخدم منفصلة", async () => {
    const db = fakeDb(), a = await device(db, "u_1"), b = await device(db, "u_2");
    await a.store.save(a.data, plus(a.data, F(85000, 40))); await tick(); assert.equal(b.data.fills.length, 0);
    assert.ok([...db.docs.keys()].every((k) => k.startsWith("data/users/u_1/")));
  });
  await testA("سحابة: لا كتابة قبل تأكيد التحميل", async () => {
    const db = fakeDb({ cache: true }), a = await device(db);
    assert.equal((await a.store.save(a.data, plus(a.data, F(85000, 40)))).ok, false); assert.equal(db.st.writes, 0);
  });
  await testA("سحابة: إعادة المحاولة عند الانقطاع المؤقت، والإعلان عند الفشل", async () => {
    const db = fakeDb(), a = await device(db);
    db.st.fail = 1; assert.ok((await a.store.save(a.data, plus(a.data, F(85000, 40)))).ok); await tick();
    db.st.fail = 9; db.st.code = "quota_exceeded";
    assert.equal((await a.store.save(a.data, plus(a.data, F(85500, 40)), true)).ok, false); await tick(); assert.equal(a.data.fills.length, 1);
  });
  await testA("سحابة: نسخة قبل المسح ثم استعادتها كاملة", async () => {
    const db = fakeDb(), a = await device(db), big = S.defaults(); big.maintenance.push(MT({ id: 'm1' }));
    for (let i = 0; i < 900; i++) big.fills.push({ ...F(85000 + i * 500, 40), date: "2026-01-01", note: "ملاحظة عربية " + i });
    assert.ok((await a.store.save(a.data, big)).ok); await tick(); const saved = a.data;
    assert.equal(saved.fills.length, 900); assert.equal(saved.maintenance.length, 1);
    assert.ok((await a.store.save(saved, S.defaults(), true)).ok); await tick(); assert.equal(a.data.fills.length, 0);
    const [h] = await a.store.listBackups(); assert.ok(h.parts > 1); assert.deepEqual(await a.store.getBackup(h.id), saved);
    assert.ok([...db.docs.values()].every((v) => Buffer.byteLength(JSON.stringify(v)) < 256 * 1024));
  });
console.log("\nنجحت كل الاختبارات: " + n);
})().catch((e) => { console.error(e); process.exit(1); });
