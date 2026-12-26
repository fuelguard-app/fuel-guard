/* charts.js — رسوم بيانية مرسومة بـ SVG دون أي مكتبة خارجية، فتعمل بلا إنترنت.
   الزمن يسير من اليمين (الأقدم) إلى اليسار (الأحدث) كما تُقرأ العربية. */
(function (root) {
  "use strict";
  const FG = (root.FG = root.FG || {});
  const NS = "http://www.w3.org/2000/svg";

  function el(name, attrs, text) {
    const n = document.createElementNS(NS, name);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    return n;
  }

  // يختار أرقامًا مرتبة للمحور مثل 0، 5، 10
  function niceTicks(min, max) {
    const raw = (max - min || 1) / 4, mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((x) => x * mag).find((x) => x >= raw * 0.999);
    const lo = Math.floor(min / step + 1e-9) * step, out = [];
    for (let v = lo; v < max + step * 0.999; v += step) out.push(+v.toFixed(6));
    return out;
  }

  /* opts: { type:"line"|"bar", points:[{label,value,flag,tip:[..]}] (value = null تعني لا قياس، فيُترك مكانها فارغًا), color:"blue"|"green", dots, digits, ref:{name,value}, title } */
  function draw(box, opts) {
    box.textContent = "";
    const pts = opts.points;
    const known = pts.filter((p) => p.value != null);
    if (known.length < (opts.type === "line" ? 2 : 1)) {
      const p = document.createElement("p");
      p.className = "empty";
      p.textContent = opts.empty || "لا توجد بيانات كافية لهذا الرسم في الفترة المختارة.";
      box.append(p);
      return;
    }
    const W = Math.max(280, box.clientWidth || 600), H = 240, m = { t: 26, r: 50, b: 30, l: 18 };
    const vals = known.map((p) => p.value).concat(opts.ref ? [opts.ref.value] : []);
    const top = Math.max(...vals), low = Math.min(...vals);
    const ticks = niceTicks(opts.type === "bar" ? 0 : Math.max(0, low - (top - low || top * 0.1) * 0.25), top);
    const y0 = ticks[0], y1 = ticks[ticks.length - 1];
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    const band = pw / pts.length;
    const x = (i) => opts.type === "bar" ? W - m.r - band * (i + 0.5) : W - m.r - 12 - ((pw - 24) * i) / (pts.length - 1);
    const y = (v) => m.t + ph - ((v - y0) / (y1 - y0)) * ph;
    const f = (v) => FG.utils.fmt(v, opts.digits || 0);
    const tickDigits = Math.min(3, ...[0, 1, 2, 3].filter((d) => ticks.every((t) => Math.abs(+t.toFixed(d) - t) < 1e-6)));

    const svg = el("svg", { viewBox: `0 0 ${W} ${H}`, width: "100%", height: H, role: "group", "aria-label": opts.title, class: opts.color || "green" });
    ticks.forEach((t) => {
      svg.append(el("line", { x1: m.l, x2: W - m.r, y1: y(t), y2: y(t), class: "grid-line" }));
      svg.append(el("text", { x: W - m.r + 8, y: y(t) + 4, class: "tick", "text-anchor": "start" }, FG.utils.fmt(t, tickDigits)));
    });
    const every = Math.ceil(pts.length / Math.max(2, Math.floor(pw / 74)));
    pts.forEach((p, i) => {
      if (i % every === 0) svg.append(el("text", { x: x(i), y: H - 8, class: "tick", "text-anchor": "middle" }, p.label));
    });

    if (opts.type === "bar") pts.forEach((p, i) => {
      if (p.value == null) return;
      const w = Math.min(24, band - 2), h = Math.max(0, y(y0) - y(p.value)), r = Math.min(4, h, w / 2), X = x(i) - w / 2, Y = y(p.value);
      svg.append(el("path", { d: `M${X},${Y + h}V${Y + r}Q${X},${Y} ${X + r},${Y}H${X + w - r}Q${X + w},${Y} ${X + w},${Y + r}V${Y + h}Z`, class: "bar", "data-i": i }));
    });
    if (opts.ref) {
      svg.append(el("line", { x1: m.l, x2: W - m.r, y1: y(opts.ref.value), y2: y(opts.ref.value), class: "ref-line" }));
      svg.append(el("text", { x: W - m.r, y: 13, class: "ref-text", "text-anchor": "end" }, "- - " + opts.ref.name + ": " + f(opts.ref.value)));
    }
    if (opts.type === "line") {
      const runs = []; // كل مجموعة متصلة من القياسات خط مستقل، فلا نصل بين نقطتين بينهما فراغ
      pts.forEach((p, i) => { if (p.value == null) return; if (i && pts[i - 1].value != null) runs[runs.length - 1].push(i); else runs.push([i]); });
      runs.forEach((r) => {
        const d = r.map((i, k) => (k ? "L" : "M") + x(i) + "," + y(pts[i].value)).join("");
        svg.append(el("path", { d: d + `L${x(r[r.length - 1])},${y(y0)}L${x(r[0])},${y(y0)}Z`, class: "area" }), el("path", { d, class: "line" }));
      });
      pts.forEach((p, i) => {
        if (p.value == null || (opts.dots === false && !p.flag)) return;
        // الفترات غير الطبيعية تظهر كمعيّن بلون مختلف: الشكل واللون معًا
        const X = x(i), Y = y(p.value);
        svg.append(p.flag
          ? el("path", { d: `M${X},${Y - 8}L${X + 8},${Y}L${X},${Y + 8}L${X - 8},${Y}Z`, class: "dot flag" })
          : el("circle", { cx: X, cy: Y, r: 4.5, class: "dot" }));
      });
    }

    const cross = el("line", { y1: m.t, y2: H - m.b, class: "cross", visibility: "hidden" });
    svg.append(cross);
    const tip = document.createElement("div");
    tip.className = "tip";
    tip.hidden = true;
    const show = (i) => {
      const p = pts[i];
      tip.textContent = "";
      const b = document.createElement("strong");
      b.textContent = f(p.value) + " " + (opts.unit || "");
      tip.append(b);
      [p.full || p.label].concat(p.tip || []).forEach((t) => { const d = document.createElement("div"); d.textContent = t; tip.append(d); });
      tip.hidden = false;
      const scale = svg.getBoundingClientRect().width / W;
      tip.style.left = Math.min(Math.max(x(i) * scale - tip.offsetWidth / 2, 0), box.clientWidth - tip.offsetWidth) + "px";
      tip.style.top = Math.max(0, y(p.value) - tip.offsetHeight - 14) + "px";
      if (opts.type === "line") { cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("visibility", "visible"); }
      svg.querySelectorAll(".bar").forEach((n) => n.classList.toggle("on", +n.dataset.i === i));
    };
    const hide = () => { tip.hidden = true; cross.setAttribute("visibility", "hidden"); svg.querySelectorAll(".bar.on").forEach((n) => n.classList.remove("on")); };
    // مساحة لمس واسعة لكل نقطة، وتعمل أيضًا بلوحة المفاتيح
    pts.forEach((p, i) => {
      if (p.value == null) return;
      const w = opts.type === "bar" ? band : (pw - 24) / (pts.length - 1);
      const hit = el("rect", { x: x(i) - w / 2, y: m.t, width: w, height: ph, class: "hit", tabindex: 0, role: "img",
        "aria-label": (p.full || p.label) + ": " + f(p.value) + " " + (opts.unit || "") });
      ["pointerenter", "pointerdown", "focus"].forEach((e) => hit.addEventListener(e, () => show(i)));
      hit.addEventListener("blur", hide);
      svg.append(hit);
    });
    svg.addEventListener("pointerleave", hide);
    box.append(svg, tip);
  }

  FG.charts = { draw, niceTicks };
  if (typeof module !== "undefined") module.exports = FG;
})(typeof window !== "undefined" ? window : globalThis);
