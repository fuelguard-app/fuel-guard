/* car.js — رسم Mazda 6 موديل 2021 من الجانب والأمام والخلف.
   رسم متجهي (SVG) بنسب السيارة الحقيقية: كل وحدة تساوي 5 مم. ليس صورة فوتوغرافية.
   لون الهيكل يأتي من متغير واحد (--paint) فيمكن تغييره من الإعدادات. */
(function (root) {
  "use strict";
  const FG = (root.FG = root.FG || {});
  const COLORS = {
    red: ["أحمر", "#a3121f"], white: ["أبيض", "#dfe3e6"], gray: ["رمادي", "#5d646b"],
    black: ["أسود", "#1d2126"], blue: ["أزرق", "#16365f"], silver: ["فضي", "#a4abb1"],
  };

  // تدرجات الإضاءة المشتركة. p بادئة تمنع تعارض الأسماء بين الرسوم الثلاثة.
  const defs = (p) => `<defs>
    <linearGradient id="${p}shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".42"/><stop offset=".28" stop-color="#fff" stop-opacity=".1"/><stop offset=".5" stop-color="#000" stop-opacity=".12"/><stop offset=".72" stop-color="#000" stop-opacity=".34"/><stop offset="1" stop-color="#000" stop-opacity=".74"/></linearGradient>
    <linearGradient id="${p}glass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b4b5c"/><stop offset=".45" stop-color="#141b23"/><stop offset="1" stop-color="#07090c"/></linearGradient>
    <linearGradient id="${p}chrome" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#9aa6b1"/><stop offset="1" stop-color="#dfe6ec"/></linearGradient>
    <linearGradient id="${p}lamp" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2c353f"/><stop offset="1" stop-color="#0b0e12"/></linearGradient>
    <linearGradient id="${p}tail" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ff5a4d"/><stop offset=".5" stop-color="#b3101a"/><stop offset="1" stop-color="#5a060c"/></linearGradient>
    <radialGradient id="${p}rim" cx=".4" cy=".3" r=".8"><stop offset="0" stop-color="#dfe5ea"/><stop offset=".55" stop-color="#8b959f"/><stop offset="1" stop-color="#3e464e"/></radialGradient>
    <radialGradient id="${p}floor"><stop offset="0" stop-color="#000" stop-opacity=".95"/><stop offset=".7" stop-color="#000" stop-opacity=".6"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient>
    <pattern id="${p}mesh" width="7" height="6" patternUnits="userSpaceOnUse"><rect width="7" height="6" fill="#07090b"/><path d="M0 3L3.5 .8L7 3L3.5 5.2Z" fill="none" stroke="#4a535c" stroke-width=".9"/></pattern>
    <filter id="${p}b3" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="3"/></filter>
    <filter id="${p}b8" x="-20%" y="-80%" width="140%" height="260%"><feGaussianBlur stdDeviation="8"/></filter>
  </defs>`;

  function wheel(p, cx, cy) {
    const rot = (n, d, extra) => Array.from({ length: n }, (_, i) => `<path d="${d}" transform="rotate(${(360 / n) * i + (extra || 0)})"/>`).join("");
    return `<g transform="translate(${cx} ${cy})">
      <circle r="68" fill="#0c0e11"/><circle r="66" fill="none" stroke="#23282e" stroke-width="2"/><circle r="59" fill="none" stroke="#1a1e23" stroke-width="3"/>
      <circle r="52" fill="#14181c"/><circle r="38" fill="#2b3036"/><circle r="38" fill="none" stroke="#454c54" stroke-width="1.5"/><path d="M-38 -10A39 39 0 0 1 -30 -25L-22 -18A28 28 0 0 0 -28 -8Z" fill="#6b1218"/>
      <g fill="url(#${p}rim)">${rot(10, "M-2.6 -10L-5.6 -49.5L-1.4 -50.5L0 -30L1.4 -50.5L5.6 -49.5L2.6 -10Z")}</g>
      <circle r="51" fill="none" stroke="url(#${p}rim)" stroke-width="3.4"/><circle r="12" fill="url(#${p}rim)"/><circle r="7" fill="#1a1f25"/><circle r="6.8" fill="none" stroke="#aab4bd" stroke-width=".8"/>
      <g fill="#20262c">${rot(5, "M-1.6 -10.4h3.2v2.6h-3.2z", 18)}</g></g>`;
  }
  const badge = (x, y, r) => `<g transform="translate(${x} ${y}) scale(${r / 16})" fill="none" stroke="#e8eef3"><ellipse rx="17" ry="13.5" stroke-width="2.2"/><path d="M-15 -4C-8 -4 -4 -1 0 5C4 -1 8 -4 15 -4" stroke-width="2.6"/></g>`;

  const SIDE = "M56 296C46 284 41 264 42 242C42 222 45 206 54 197C66 186 84 180 104 175C166 157 250 145 336 136C376 112 420 86 470 70C520 54 584 49 636 53C706 58 768 80 818 109C838 120 852 125 870 126C912 124 958 122 994 127C1003 130 1006 137 1005 147C1009 168 1013 190 1012 214C1012 244 1009 268 1000 290C995 301 985 305 970 306L869 306A76 76 0 1 0 727 306L303 310A76 76 0 1 0 161 306L76 304C67 303 60 301 56 296Z";

  function side() {
    const p = "cs";
    return `<svg viewBox="0 0 1054 372" role="img" aria-label="رسم Mazda 6 موديل 2021 من الجانب">${defs(p)}
    <clipPath id="${p}clip"><path d="${SIDE}"/></clipPath>
    <ellipse cx="520" cy="341" rx="520" ry="20" fill="url(#${p}floor)"/>
    <path d="M160 306V250Q232 160 304 250V306ZM726 306V250Q798 160 870 250V306Z" fill="#050608"/>
    <path d="${SIDE}" fill="var(--paint)"/>
    <g clip-path="url(#${p}clip)">
      <path d="${SIDE}" fill="url(#${p}shade)"/>
      <path d="M40 214C150 188 260 178 420 182C600 186 760 172 1014 160L1014 190C800 200 640 214 470 210C320 206 180 214 40 246Z" fill="#fff" opacity=".2" filter="url(#${p}b8)"/>
      <path d="M150 232C300 222 480 236 640 232C760 229 880 214 1014 206L1014 300L150 300Z" fill="#000" opacity=".26" filter="url(#${p}b8)"/>
      <path d="M96 180C170 161 250 149 336 141" stroke="#fff" stroke-width="7" opacity=".5" fill="none" filter="url(#${p}b3)"/>
      <path d="M872 129C915 127 960 126 996 131" stroke="#fff" stroke-width="5" opacity=".55" fill="none" filter="url(#${p}b3)"/>
      <path d="M118 208C220 176 330 176 440 190C560 204 640 212 716 210" stroke="#fff" stroke-width="3" opacity=".5" fill="none" filter="url(#${p}b3)"/>
      <path d="M118 212C220 181 330 181 440 195C560 209 640 217 716 215" stroke="#000" stroke-width="4" opacity=".38" fill="none" filter="url(#${p}b3)"/>
      <path d="M640 186C720 172 800 160 940 156" stroke="#fff" stroke-width="4" opacity=".45" fill="none" filter="url(#${p}b3)"/>
      <path d="M310 286C440 272 600 276 724 262" stroke="#fff" stroke-width="5" opacity=".28" fill="none" filter="url(#${p}b3)"/>
      <path d="M161 306A76 76 0 1 1 303 310M727 306A76 76 0 1 1 869 306" stroke="#000" stroke-width="9" opacity=".4" fill="none" filter="url(#${p}b3)"/>
      <path d="M300 300L730 296L730 314L300 314Z" fill="#0b0d10"/><path d="M42 286C60 292 110 294 160 294L160 312H40ZM868 290C920 290 970 286 1006 278L1000 312H868Z" fill="#0b0d10"/>
    </g>
    <path d="M364 139C402 112 442 88 484 77C540 63 610 60 650 65C712 72 764 92 806 119C780 126 742 129 700 130Z" fill="url(#${p}glass)"/>
    <path d="M408 136C440 108 472 90 506 80L560 72L500 134ZM612 68L650 68C690 73 716 82 734 90L716 129L640 131Z" fill="#a9c4dc" opacity=".13"/>
    <path d="M578 66L590 66L594 133L580 134ZM720 82L728 86L738 129L731 129Z" fill="#07090b"/>
    <path d="M400 114L412 137" stroke="#07090b" stroke-width="4"/>
    <path d="M362 141L700 132C744 131 782 128 808 121C772 95 720 74 660 65" fill="none" stroke="url(#${p}chrome)" stroke-width="2.6" stroke-linecap="round"/>
    <g fill="none" stroke="#000" stroke-opacity=".55" stroke-width="1.7"><path d="M352 142C346 190 348 250 362 296"/><path d="M586 135C592 180 590 250 582 298"/><path d="M738 130C756 160 748 184 728 214"/><path d="M336 137C300 146 200 162 130 183"/><path d="M868 128C880 142 884 150 936 158"/><path d="M362 296L582 298M582 298L718 294"/></g>
    <g fill="none" stroke="#fff" stroke-opacity=".22" stroke-width="1"><path d="M354 142C348 190 350 250 364 295"/><path d="M588 135C594 180 592 250 584 297"/></g>
    <g><path d="M532 164q24 -5 42 -1q3 5 -2 7q-20 3 -40 1z M686 157q22 -5 38 -2q3 5 -2 7q-18 3 -36 2z" fill="var(--paint)"/><path d="M532 164q24 -5 42 -1M686 157q22 -5 38 -2" stroke="#fff" stroke-opacity=".7" stroke-width="1.6" fill="none"/><path d="M533 171q20 2 40 -1M687 164q18 1 36 -2" stroke="#000" stroke-opacity=".5" stroke-width="2" fill="none"/></g>
    <path d="M376 140C374 126 384 119 402 119C416 119 420 128 418 138C408 144 388 145 376 140Z" fill="var(--paint)"/><path d="M376 140C374 126 384 119 402 119C416 119 420 128 418 138C408 144 388 145 376 140Z" fill="url(#${p}shade)"/><path d="M380 137q18 5 37 0" stroke="#000" stroke-width="2.5" opacity=".6" fill="none"/>
    <path d="M56 199C78 187 104 182 138 179C132 194 108 203 58 208Z" fill="url(#${p}lamp)" stroke="#cfd8e0" stroke-opacity=".5" stroke-width=".8"/><path d="M63 203C86 198 108 195 126 187" stroke="#e9f5ff" stroke-width="3" fill="none" stroke-linecap="round"/><circle cx="90" cy="194" r="4" fill="#cfe6fa"/>
    <path d="M46 214C48 210 53 208 60 208C55 226 52 250 58 268L49 262C43 248 43 230 46 214Z" fill="#0a0c0f"/><path d="M58 208C90 206 116 199 137 183" stroke="url(#${p}chrome)" stroke-width="2.4" fill="none"/>
    <path d="M1005 147C980 146 954 148 930 156C944 168 976 172 1008 170Z" fill="url(#${p}tail)" stroke="#2a0508" stroke-width="1"/><path d="M944 157C964 152 986 151 1004 152" stroke="#ffb3aa" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <path d="M986 124C998 124 1007 128 1010 131L996 131Z" fill="var(--paint)"/><path d="M1000 238h11l-1 14h-10z" fill="#c9202b"/>
    ${wheel(p, 232, 272)}${wheel(p, 798, 272)}
    </svg>`;
  }

  // يكمل النصف الأيمن بنصفه المعكوس حول x=300 ليبقى الشكل متماثلًا تمامًا
  function sym(start, segs) {
    const m = ([x, y]) => [600 - x, y], pts = [start, ...segs.map((s) => s[2])];
    let d = `M${start}` + segs.map((s) => `C${s[0]} ${s[1]} ${s[2]}`).join("");
    for (let i = segs.length - 1; i >= 0; i--) d += `C${m(segs[i][1])} ${m(segs[i][0])} ${m(pts[i])}`;
    return d + "Z";
  }
  const both = (g) => `${g}<g transform="translate(600 0) scale(-1 1)">${g}</g>`;
  const END = sym([300, 50], [[[352, 50], [392, 53], [406, 64]], [[424, 88], [438, 112], [450, 136]], [[470, 146], [481, 166], [484, 194]], [[488, 232], [486, 272], [478, 300]], [[474, 310], [462, 313], [440, 314]], [[390, 316], [340, 316], [300, 316]]]);
  const tires = `<ellipse cx="300" cy="341" rx="236" ry="17" fill="url(#PXfloor)"/>` + both(`<path d="M430 262h50q5 0 5 8v62q0 9 -9 9h-34q-9 0 -10 -9z" fill="#0b0d10"/><path d="M446 300v38M458 300v38M470 300v38" stroke="#20252b" stroke-width="2"/>`);
  const mirrors = both(`<path d="M442 138C452 126 480 124 496 130C502 140 498 154 488 156C470 157 452 152 442 146Z" fill="var(--paint)"/><path d="M442 138C452 126 480 124 496 130C502 140 498 154 488 156C470 157 452 152 442 146Z" fill="url(#PXshade)"/>`);

  function front() {
    const p = "cf", hood = sym([300, 136], [[[350, 135], [400, 134], [436, 134]], [[452, 144], [462, 164], [466, 184]], [[440, 186], [412, 188], [390, 194]], [[360, 196], [330, 197], [300, 197]]]);
    return `<svg viewBox="50 20 500 352" role="img" aria-label="رسم Mazda 6 موديل 2021 من الأمام">${defs(p)}<clipPath id="${p}clip"><path d="${END}"/></clipPath>
    ${(tires + mirrors).replace(/PX/g, p)}
    <path d="${END}" fill="var(--paint)"/><g clip-path="url(#${p}clip)"><path d="${END}" fill="url(#${p}shade)"/>
      <path d="${hood}" fill="#fff" opacity=".13"/>
      <path d="M170 176C230 162 370 162 430 176L420 188C370 178 230 178 180 188Z" fill="#fff" opacity=".3" filter="url(#${p}b8)"/>
      ${both(`<path d="M352 138C372 152 384 172 388 192" stroke="#000" stroke-width="5" opacity=".34" fill="none" filter="url(#${p}b3)"/><path d="M357 138C377 152 389 172 393 190" stroke="#fff" stroke-width="3" opacity=".6" fill="none" filter="url(#${p}b3)"/><path d="M446 140C466 150 478 172 482 200" stroke="#fff" stroke-width="5" opacity=".45" fill="none" filter="url(#${p}b3)"/><path d="M404 236C430 226 460 226 484 220" stroke="#fff" stroke-width="7" opacity=".28" fill="none" filter="url(#${p}b8)"/><path d="M396 262C430 254 462 256 486 252L486 276C460 276 430 276 398 280Z" fill="#000" opacity=".3" filter="url(#${p}b8)"/>`)}
      <path d="M130 298C200 290 400 290 470 298L466 318H134Z" fill="#0a0c0f"/><path d="M150 300C220 294 380 294 450 300" stroke="#39424b" stroke-width="1.6" fill="none"/>
    </g>
    <path d="M300 62C346 62 382 64 396 70C414 92 426 114 436 134C392 131 344 131 300 131C256 131 208 131 164 134C174 114 186 92 204 70C218 64 254 62 300 62Z" fill="url(#${p}glass)"/>
    <path d="M214 70L268 64L232 130L176 132ZM300 64L322 64L292 130L270 130Z" fill="#a9c4dc" opacity=".12"/><path d="M190 132C230 122 270 122 300 128M300 132C340 122 380 122 416 129" stroke="#05070a" stroke-width="3" fill="none"/><rect x="287" y="66" width="26" height="9" rx="3" fill="#05070a"/>
    <path d="${hood}" fill="none" stroke="#000" stroke-opacity=".55" stroke-width="1.6"/>
    <path d="M222 201C250 198 350 198 378 201C392 205 398 214 396 224C388 246 370 264 350 273C320 278 280 278 250 273C230 264 212 246 204 224C202 214 208 205 222 201Z" fill="url(#${p}mesh)" stroke="#05070a" stroke-width="2"/>
    <path d="M476 196C450 206 424 211 400 212C400 238 380 264 350 275C320 281 280 281 250 275C220 264 200 238 200 212C176 211 150 206 124 196" fill="none" stroke="#000" stroke-opacity=".5" stroke-width="9" filter="url(#${p}b3)"/>
    <path d="M462 201C440 208 420 210 398 211C396 238 378 262 350 273C320 279 280 279 250 273C222 262 204 238 202 211C180 210 160 208 138 201" fill="none" stroke="url(#${p}chrome)" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>
    ${both(`<path d="M396 195C420 188 448 184 474 182C480 188 481 194 479 199C456 206 424 209 398 209C393 204 393 199 396 195Z" fill="url(#${p}lamp)" stroke="#dbe4ec" stroke-opacity=".45" stroke-width=".8"/><circle cx="452" cy="195" r="6" fill="#9fb6c8"/><circle cx="452" cy="195" r="3.4" fill="#f4fbff"/><circle cx="430" cy="198" r="5" fill="#8195a6"/><circle cx="430" cy="198" r="2.6" fill="#e6f3fd"/><path d="M400 205C426 205 452 203 476 197" stroke="#f1f9ff" stroke-width="2.6" fill="none" stroke-linecap="round"/>
      <path d="M392 283C420 279 450 275 476 268C477 276 475 283 471 288C444 292 416 293 396 292Z" fill="#090b0e"/><path d="M398 290C424 290 450 288 470 284" stroke="url(#${p}chrome)" stroke-width="1.8" fill="none"/>`)}
    ${badge(300, 226, 18)}
    <rect x="256" y="282" width="88" height="19" rx="3" fill="#e9edf0"/><rect x="258" y="284" width="84" height="15" rx="2" fill="none" stroke="#9ba5ae"/>
    </svg>`;
  }

  function rear() {
    const p = "cr", lid = sym([300, 127], [[[350, 126], [392, 126], [424, 130]], [[430, 140], [432, 150], [430, 160]], [[420, 184], [408, 204], [392, 216]], [[360, 219], [330, 220], [300, 220]]]);
    return `<svg viewBox="50 20 500 352" role="img" aria-label="رسم Mazda 6 موديل 2021 من الخلف">${defs(p)}<clipPath id="${p}clip"><path d="${END}"/></clipPath>
    ${(tires + mirrors).replace(/PX/g, p)}
    <path d="${END}" fill="var(--paint)"/><g clip-path="url(#${p}clip)"><path d="${END}" fill="url(#${p}shade)"/>
      <path d="M150 134C240 122 360 122 450 134L446 146C360 134 240 134 154 146Z" fill="#fff" opacity=".45" filter="url(#${p}b3)"/>
      <path d="M130 226C230 236 370 236 470 226L474 248C370 258 230 258 126 248Z" fill="#fff" opacity=".2" filter="url(#${p}b8)"/>
      <path d="M190 172C250 178 350 178 410 172L396 214H204Z" fill="#000" opacity=".2" filter="url(#${p}b8)"/>
      ${both(`<path d="M452 142C470 154 480 176 483 204" stroke="#fff" stroke-width="4" opacity=".4" fill="none" filter="url(#${p}b3)"/>`)}
      <path d="M140 276C190 268 410 268 460 276L470 320H130Z" fill="#0b0d10"/><path d="M200 284L400 284L390 312L210 312Z" fill="#14181d"/><path d="M236 286v24M268 286v24M300 286v24M332 286v24M364 286v24" stroke="#2a3037" stroke-width="3"/>
    </g>
    <path d="M300 63C346 63 380 65 394 71C410 90 420 106 428 122C388 118 344 117 300 117C256 117 212 118 172 122C180 106 190 90 206 71C220 65 254 63 300 63Z" fill="url(#${p}glass)"/><path d="M222 69L276 65L244 116L190 118Z" fill="#a9c4dc" opacity=".12"/><path d="M270 67h60" stroke="#8e1119" stroke-width="2.4" stroke-linecap="round"/>
    <path d="${lid}" fill="none" stroke="#000" stroke-opacity=".6" stroke-width="1.7"/><path d="M172 130C250 121 350 121 428 130" stroke="#000" stroke-opacity=".45" stroke-width="2" fill="none"/>
    <path d="M196 170C250 176 350 176 404 170" stroke="url(#${p}chrome)" stroke-width="3.6" fill="none"/>
    ${both(`<path d="M372 166C402 156 444 150 478 150C485 160 486 172 484 182C452 188 412 188 384 184C376 178 372 172 372 166Z" fill="url(#${p}tail)" stroke="#250407" stroke-width="1.4"/><path d="M382 171C414 163 448 159 477 159" stroke="#ffc1b8" stroke-width="2.6" fill="none" stroke-linecap="round"/><circle cx="457" cy="172" r="7.5" fill="none" stroke="#ff8f84" stroke-width="2.6"/><circle cx="432" cy="174" r="6" fill="none" stroke="#ff7468" stroke-width="2.2"/><path d="M430 158L424 187" stroke="#2a0508" stroke-width="1.2"/>
      <path d="M440 262h36l-1 9h-34z" fill="#8e1119"/><ellipse cx="426" cy="299" rx="17" ry="8.5" fill="url(#${p}chrome)"/><ellipse cx="426" cy="299" rx="13" ry="5.6" fill="#050608"/>`)}
    ${badge(300, 150, 13)}
    <path d="M244 184h112l-5 28H249z" fill="#000" opacity=".45"/><rect x="254" y="188" width="92" height="20" rx="3" fill="#e9edf0"/><rect x="256" y="190" width="88" height="16" rx="2" fill="none" stroke="#9ba5ae"/>
    <g fill="#e4eaef" font-family="Arial,sans-serif" font-weight="700" font-size="9" letter-spacing="1.4" direction="ltr"><text x="188" y="196" text-anchor="start">MAZDA 6</text></g>
    </svg>`;
  }

  // صور حقيقية مفصولة عن خلفيتها. المصدر والرخصة في img/CREDITS.md
  const NAMES = { side: "الجانب", front: "الأمام", rear: "الخلف" };
  const SRC = { side: "img/car-side.webp", front: "img/car-front.webp", rear: "img/car-rear.webp" };
  const photo = (v) => `<img src="${SRC[v]}" alt="صورة Mazda 6 من ${NAMES[v]}" draggable="false">`;

  FG.car = { COLORS, views: { side, front, rear }, photo };
  if (typeof module !== "undefined") module.exports = FG;
})(typeof window !== "undefined" ? window : globalThis);
