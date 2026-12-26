/* gauges.js — عدادات دائرية بأسلوب لوحة قيادة السيارة، مرسومة بـ SVG.
   القيمة المجهولة تُعرض "—" ولا تُملأ برقم وهمي. */
(function (root) {
  "use strict";
  const FG = (root.FG = root.FG || {});
  const NS = "http://www.w3.org/2000/svg", START = -210, SWEEP = 240, R = 104;
  function el(name, attrs, text) { const n = document.createElementNS(NS, name); for (const k in attrs) n.setAttribute(k, attrs[k]); if (text != null) n.textContent = text; return n; }
  const at = (deg, r) => { const a = (deg * Math.PI) / 180; return [130 + r * Math.cos(a), 130 + r * Math.sin(a)].map((x) => +x.toFixed(2)); };
  const arc = (from, to, r) => `M${at(from, r)}A${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${at(to, r)}`;

  /* o: { value|null, min, max, ticks:[{v,t}], big, unit, sub, tone:"blue"|"green"|"warn", marks:[{v,cls}], label } */
  function draw(box, o) {
    const deg = (v) => START + SWEEP * Math.min(1, Math.max(0, (v - o.min) / (o.max - o.min)));
    const svg = el("svg", { viewBox: "0 0 260 226", role: "img", "aria-label": o.label + ": " + o.big + " " + (o.unit || "") + ". " + (o.sub || ""), class: "gauge " + (o.tone || "blue") });
    svg.append(el("path", { d: arc(START - 6, START + SWEEP + 6, 122), class: "g-face" }), el("path", { d: arc(START, START + SWEEP, R), class: "g-track" }));
    for (let i = 0; i <= 40; i++) { const d = START + (SWEEP * i) / 40, big = i % 10 === 0; svg.append(el("path", { d: `M${at(d, 91)}L${at(d, big ? 81 : 87)}`, class: big ? "g-tick big" : "g-tick" })); }
    o.ticks.forEach((t) => { const [x, y] = at(deg(t.v), 69); svg.append(el("text", { x, y: y + 4, class: "g-num", "text-anchor": "middle" }, t.t)); });
    if (o.value != null) {
      const end = deg(o.value);
      if (end > START + 0.5) svg.append(el("path", { d: arc(START, end, R), class: "g-glow" }), el("path", { d: arc(START, end, R), class: "g-value" }));
      const [x, y] = at(end, R); svg.append(el("circle", { cx: x, cy: y, r: 8, class: "g-dot" }));
    }
    (o.marks || []).forEach((m) => svg.append(el("path", { d: `M${at(deg(m.v), 95)}L${at(deg(m.v), 114)}`, class: "g-mark " + m.cls })));
    svg.append(el("text", { x: 130, y: 134, class: "g-big", "text-anchor": "middle" }, o.big), el("text", { x: 130, y: 158, class: "g-unit", "text-anchor": "middle" }, o.unit || ""), el("text", { x: 130, y: 206, class: "g-label", "text-anchor": "middle" }, o.label));
    box.replaceChildren(svg);
  }
  FG.gauges = { draw };
})(typeof window !== "undefined" ? window : globalThis);
