import { readingDistance, verdict, smallest, blurredSmaller, ERROR } from "./core.js";
const $ = s => document.querySelector(s), svg = $("#marks"), canvas = $("#photo"), NS = "http://www.w3.org/2000/svg";
const worker = new Worker("worker.js", { type: "module" });
let job = 0, data = null, picked = null, small = false;
const limit = () => small ? .9 : 1.2;

async function open(blob) {
  $("#work").hidden = false; $("#result").replaceChildren(); svg.replaceChildren(); $("#help").hidden = true; data = null; $("#status").textContent = "Measuring the letters…";
  let bmp; try { bmp = await createImageBitmap(blob, { imageOrientation: "from-image" }); } catch { $("#status").textContent = "This file could not be opened as a photo. Try a JPG or PNG."; return; }
  const k = Math.min(1, 4000 / Math.max(bmp.width, bmp.height)), w = canvas.width = Math.round(bmp.width * k), h = canvas.height = Math.round(bmp.height * k), ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0, w, h); svg.setAttribute("viewBox", `0 0 ${w} ${h}`); $("#frame").style.maxWidth = `${(w / h * 88).toFixed(1)}vh`; $("#work").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  worker.postMessage({ id: ++job, rgba: ctx.getImageData(0, 0, w, h).data, w, h });
}
worker.onmessage = ({ data: r }) => {
  if (r.id !== job) return; data = r;
  if (!r.found) { const { width: w, height: h } = canvas, s = Math.min(w, h) * .22; data.card = { quad: [[w / 2 - s, h / 2 - s * .63], [w / 2 + s, h / 2 - s * .63], [w / 2 + s, h / 2 + s * .63], [w / 2 - s, h / 2 + s * .63]] }; }
  picked = smallest(r.lines);
  $("#status").textContent = !r.found ? "No card found. Drag the blue corners onto the corners of the card, or take a new photo with the whole card visible, on a surface of another colour than the card." : !r.lines.length ? "The card was found, but no readable line of text. Go closer and hold the phone still." : !picked ? "Tap a line to see its size." : "";
  if (r.found && picked && blurredSmaller(r.lines, picked.xMm)) $("#status").textContent = "There is smaller print here, too blurred to measure (grey). Go closer and take another photo to check it.";
  $("#help").hidden = !r.found; draw(); show();
};
worker.onerror = () => { $("#status").textContent = "Something went wrong while measuring. Reload the page and try again."; };
const el = (n, a) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); return e; };
const level = l => l.sharp ? verdict(l.xMm, limit()) : "blur";
function draw() {
  svg.replaceChildren(); if (!data) return;
  for (const l of data.lines) {
    const p = el("polygon", { points: l.box.join(" "), class: `txt ${level(l)}${l === picked ? " on" : ""}`, tabindex: 0, role: "button", "aria-label": l.sharp ? `Line of text, ${l.xMm.toFixed(2)} millimetres` : "Line of text, too blurred to measure" }), go = () => { picked = l; draw(); show(); };
    p.onclick = go; p.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); svg.querySelector(".on")?.focus(); } }; svg.append(p);
  }
  const q = data.card.quad, frame = el("polygon", { points: q.join(" "), class: "card" }); svg.append(frame);
  const r = canvas.width / canvas.clientWidth * 13;
  q.forEach((c, i) => {
    const g = el("circle", { cx: c[0], cy: c[1], r, class: "grip", tabindex: 0, role: "button", "aria-label": `Card corner ${i + 1}, move with the arrow keys` });
    const move = (x, y) => { q[i] = [Math.max(0, Math.min(canvas.width, x)), Math.max(0, Math.min(canvas.height, y))]; g.setAttribute("cx", q[i][0]); g.setAttribute("cy", q[i][1]); frame.setAttribute("points", q.join(" ")); };
    g.onpointerdown = e => { e.preventDefault(); g.setPointerCapture(e.pointerId); g.onpointermove = m => { const b = canvas.getBoundingClientRect(); move((m.clientX - b.left) / b.width * canvas.width, (m.clientY - b.top) / b.height * canvas.height); }; g.onpointerup = () => { g.onpointermove = g.onpointerup = null; again(true); }; };
    let wait; g.onkeydown = e => { const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!d) return; e.preventDefault(); const s = r / (e.shiftKey ? 13 : 3); move(q[i][0] + d[0] * s, q[i][1] + d[1] * s); clearTimeout(wait); wait = setTimeout(() => again(false), 900); }; svg.append(g);
  });
}
function again(snap) { $("#status").textContent = "Measuring again…"; worker.postMessage({ id: ++job, quad: data.card.quad, snap }); }
function crop(l) { // the chosen line, cut out of the photo
  const [a, b, c, d] = l.box, w = Math.hypot(b[0] - a[0], b[1] - a[1]), h = Math.hypot(d[0] - a[0], d[1] - a[1]), W = 720, k = Math.min(W / (w + h), 90 / h * 1.4), cv = document.createElement("canvas"), pad = h * .5, x = cv.getContext("2d");
  cv.className = "crop"; cv.width = W; cv.height = Math.round((h + 2 * pad) * k); cv.setAttribute("role", "img"); cv.setAttribute("aria-label", "The chosen line, enlarged");
  x.scale(k, k); x.translate(pad * .5, pad); x.rotate(-Math.atan2(b[1] - a[1], b[0] - a[0])); x.translate(-a[0], -a[1]); x.drawImage(canvas, 0, 0); return cv;
}
function show() {
  const box = $("#result"); box.replaceChildren(); const l = picked; if (!l || !data.found) return;
  const add = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; box.append(e); return e; };
  box.append(crop(l));
  if (!l.sharp) { add("p", "verdict", "Too small or too blurred in this photo to measure."); add("p", "what", "Go closer, keep the card in the picture and take the photo again."); return; }
  const s = add("p", "size", l.xMm.toFixed(2)); s.insertAdjacentHTML("beforeend", " <small>mm</small>");
  add("p", "what", `${l === smallest(data.lines) ? (blurredSmaller(data.lines, l.xMm) ? "Smallest print sharp enough to measure. " : "Smallest print found. ") : ""}${l.capitals ? `These look like capitals or numbers, ${l.letterMm.toFixed(2)} mm high. A small “x” of this font would be about this size.` : "Height of a small “x”."} Usually right to within ${Math.round(l.xMm * ERROR * 100) / 100} mm.`);
  const v = verdict(l.xMm, limit()), m = limit().toFixed(1);
  add("p", `verdict ${v}-t`, { below: `Smaller than the ${m} mm EU minimum for food labels`, close: `Too close to the ${m} mm EU minimum to call`, above: `Bigger than the ${m} mm EU minimum for food labels` }[v]);
  const p = add("label", "pack"), c = document.createElement("input"); c.type = "checkbox"; c.checked = small; c.onchange = () => { small = c.checked; draw(); show(); $(".pack input").focus(); }; p.append(c, "Small pack: its largest side is under 80 cm², about half a postcard");
  add("h2", "", "Hold it this close to read easily"); const ul = add("ul", "dist");
  for (const [n, a] of [["Good or corrected sight (20/20)", 1], ["Weaker sight (20/40)", .5]]) { const d = readingDistance(l.xMm, a), li = document.createElement("li"); li.innerHTML = `<div class="row"><span>${n}</span><b>${Math.round(d)} cm</b></div><div class="bar"><i style="width:${Math.min(100, d / 60 * 100)}%"></i></div>`; ul.append(li); }
  add("p", "quiet", "The blue mark is 40 cm, a usual reading distance.");
}
$("#file").onchange = e => { if (e.target.files[0]) open(e.target.files[0]); e.target.value = ""; };
$("#sample").onclick = async () => open(await (await fetch("example.jpg")).blob());
addEventListener("dragover", e => e.preventDefault()); addEventListener("drop", e => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) open(f); });
addEventListener("resize", () => data && draw());
