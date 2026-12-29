// Measures printed letters in millimetres from one photo that also shows a bank card.
// No libraries, no server. The same file runs in the browser and in Node (tests, evaluation).

export const CARD = { w: 85.6, h: 53.98 }; // ISO/IEC 7810 ID-1, every bank card

// ---------- small linear algebra ----------
export function homography(src, dst) {
  const A = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) {
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    [A[c], A[p]] = [A[p], A[c]];
    if (Math.abs(A[c][c]) < 1e-12) return null;
    for (let r = 0; r < 8; r++) if (r !== c) {
      const f = A[r][c] / A[c][c];
      if (f) for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k];
    }
  }
  return [...A.map((r, i) => r[8] / r[i]), 1];
}
export const apply = (H, x, y) => {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
};
const mul = (A, B) => [0, 1, 2].flatMap(r => [0, 1, 2].map(c => A[3 * r] * B[c] + A[3 * r + 1] * B[3 + c] + A[3 * r + 2] * B[6 + c]));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const polyArea = p => Math.abs(p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - a[1] * b[0]; }, 0)) / 2;
const median = a => { const s = [...a].sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };

// ---------- image helpers (one Float32Array per channel) ----------
function boxBlur(src, w, h, r) {
  if (r < 1) return src;
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const o = y * w; let s = 0;
    for (let i = -r; i <= r; i++) s += src[o + Math.min(w - 1, Math.max(0, i))];
    for (let x = 0; x < w; x++) { tmp[o + x] = s / n; s += src[o + Math.min(w - 1, x + r + 1)] - src[o + Math.max(0, x - r)]; }
  }
  const col = new Float32Array(w);
  for (let i = -r; i <= r; i++) { const o = Math.min(h - 1, Math.max(0, i)) * w; for (let x = 0; x < w; x++) col[x] += tmp[o + x]; }
  for (let y = 0; y < h; y++) {
    const o = y * w, a = Math.min(h - 1, y + r + 1) * w, b = Math.max(0, y - r) * w;
    for (let x = 0; x < w; x++) { out[o + x] = col[x] / n; col[x] += tmp[a + x] - tmp[b + x]; }
  }
  return out;
}
function extreme(src, w, h, r, sign) { // sliding minimum (sign 1) or maximum (-1) over a square
  const pass = (inp, n, m, step, jump) => {
    const out = new Float32Array(inp.length), q = new Int32Array(n);
    for (let j = 0; j < m; j++) {
      const o = j * jump; let a = 0, b = 0;
      for (let i = 0; i < n + r; i++) {
        if (i < n) { const v = sign * inp[o + i * step]; while (b > a && sign * inp[o + q[b - 1] * step] >= v) b--; q[b++] = i; }
        if (i >= r) { while (q[a] < i - 2 * r) a++; out[o + (i - r) * step] = inp[o + q[a] * step]; }
      }
    }
    return out;
  };
  return pass(pass(src, w, h, 1, w), h, w, w, 1);
}
function shrink(rgba, w, h, maxSide) {
  const k = Math.max(1, Math.max(w, h) / maxSide), W = Math.floor(w / k), H = Math.floor(h / k), ch = [0, 1, 2].map(() => new Float32Array(W * H));
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.floor(x * k), x1 = Math.max(x0 + 1, Math.floor((x + 1) * k)), y0 = Math.floor(y * k), y1 = Math.max(y0 + 1, Math.floor((y + 1) * k));
    let r = 0, g = 0, b = 0, n = 0;
    for (let v = y0; v < y1; v++) for (let u = x0; u < x1; u++) { const i = (v * w + u) * 4; r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2]; n++; }
    const o = y * W + x; ch[0][o] = r / n; ch[1][o] = g / n; ch[2][o] = b / n;
  }
  return { ch, w: W, h: H, k };
}
function label(mask, w, h, want) { // 8-connected parts of pixels equal to want
  const id = new Int32Array(w * h), stack = new Int32Array(w * h), parts = [null];
  for (let s = 0; s < w * h; s++) {
    if (mask[s] !== want || id[s]) continue;
    const n = parts.length, p = { x0: w, y0: h, x1: 0, y1: 0, a: 0, seed: s };
    let t = 0; stack[t++] = s; id[s] = n;
    while (t) {
      const i = stack[--t], x = i % w, y = (i - x) / w; p.a++;
      if (x < p.x0) p.x0 = x; if (x > p.x1) p.x1 = x; if (y < p.y0) p.y0 = y; if (y > p.y1) p.y1 = y;
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) {
        const j = v * w + u; if (mask[j] === want && !id[j]) { id[j] = n; stack[t++] = j; }
      }
    }
    parts.push(p);
  }
  return { id, parts };
}

// ---------- the card ----------
function hull(pts) {
  pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = list => { const o = []; for (const p of list) { while (o.length > 1 && (o.at(-1)[0] - o.at(-2)[0]) * (p[1] - o.at(-2)[1]) - (o.at(-1)[1] - o.at(-2)[1]) * (p[0] - o.at(-2)[0]) <= 0) o.pop(); o.push(p); } o.pop(); return o; };
  return [...half(pts), ...half([...pts].reverse())];
}
function toQuad(hu) {
  const p = [...hu];
  while (p.length > 4) {
    let best = 0, ba = Infinity;
    for (let i = 0; i < p.length; i++) { const a = polyArea([p.at(i - 1), p[i], p[(i + 1) % p.length]]); if (a < ba) { ba = a; best = i; } }
    p.splice(best, 1);
  }
  return p;
}
const sample = (c, w, h, x, y) => {
  if (x < 0 || y < 0 || x > w - 1.001 || y > h - 1.001) return NaN;
  const a = x | 0, b = y | 0, f = x - a, g = y - b, o = b * w + a;
  return (c[o] * (1 - f) + c[o + 1] * f) * (1 - g) + (c[o + w] * (1 - f) + c[o + w + 1] * f) * g;
};
/** Move each side onto the strongest edge near it. Corners are round, so only the straight middle is used. */
function snap(img, quad, reach, step) {
  const lines = []; let support = 0;
  for (let i = 0; i < 4; i++) {
    const a = quad[i], b = quad[(i + 1) % 4], L = dist(a, b), tx = (b[0] - a[0]) / L, ty = (b[1] - a[1]) / L, nx = -ty, ny = tx, N = 48;
    let pts = [];
    for (let j = 0; j < N; j++) {
      const t = .12 + .76 * j / (N - 1), px = a[0] + tx * L * t, py = a[1] + ty * L * t; let best = 0, bd = 0; const g = [];
      for (let d = -reach; d <= reach + 1e-9; d += step) {
        let m = 0;
        for (const c of img.ch) { const v = sample(c, img.w, img.h, px + nx * (d + step), py + ny * (d + step)) - sample(c, img.w, img.h, px + nx * (d - step), py + ny * (d - step)); if (Math.abs(v) > m) m = Math.abs(v); }
        g.push(m); if (m > best) { best = m; bd = g.length - 1; }
      }
      if (best < 7) continue;
      const l = g[bd - 1] ?? 0, r = g[bd + 1] ?? 0, den = l - 2 * best + r, off = den ? .5 * (l - r) / den : 0;
      pts.push([t * L, -reach + step * (bd + Math.max(-.5, Math.min(.5, off)))]);
    }
    if (pts.length < N * .4) return null;
    // robust straight line: best pair by votes, then least squares on its voters
    const tol = Math.max(step * 1.2, reach * .09); let vote = [];
    for (let p = 0; p < pts.length; p += 2) for (let q = p + 8; q < pts.length; q += 3) {
      const s = (pts[q][1] - pts[p][1]) / (pts[q][0] - pts[p][0]), v = pts.filter(z => Math.abs(z[1] - pts[p][1] - s * (z[0] - pts[p][0])) < tol);
      if (v.length > vote.length) vote = v;
    }
    if (vote.length < N * .3) return null;
    support += vote.length / N / 4;
    const mx = vote.reduce((s, z) => s + z[0], 0) / vote.length, my = vote.reduce((s, z) => s + z[1], 0) / vote.length;
    const sl = vote.reduce((s, z) => s + (z[0] - mx) * (z[1] - my), 0) / vote.reduce((s, z) => s + (z[0] - mx) ** 2, 0), at = t => { const d = my + sl * (t - mx); return [a[0] + tx * t + nx * d, a[1] + ty * t + ny * d]; };
    lines.push([at(0), at(L)]);
  }
  const cross = ([a, b], [c, d]) => {
    const den = (a[0] - b[0]) * (c[1] - d[1]) - (a[1] - b[1]) * (c[0] - d[0]); if (Math.abs(den) < 1e-9) return null;
    const p = a[0] * b[1] - a[1] * b[0], q = c[0] * d[1] - c[1] * d[0];
    return [(p * (c[0] - d[0]) - (a[0] - b[0]) * q) / den, (p * (c[1] - d[1]) - (a[1] - b[1]) * q) / den];
  };
  const out = [0, 1, 2, 3].map(i => cross(lines[(i + 3) % 4], lines[i]));
  return out.some(p => !p) ? null : { quad: out, support };
}
/** Corners in the order that puts the long side of the card on the x axis. */
export function orderCard(q) {
  const c = [0, 1].map(k => q.reduce((s, p) => s + p[k], 0) / 4); let p = [...q].sort((a, b) => Math.atan2(a[1] - c[1], a[0] - c[0]) - Math.atan2(b[1] - c[1], b[0] - c[0]));
  if (dist(p[0], p[1]) + dist(p[2], p[3]) < dist(p[1], p[2]) + dist(p[3], p[0])) p = [p[1], p[2], p[3], p[0]];
  // of the two remaining choices take the one that is not upside down in the photo
  if (p[0][1] + p[1][1] > p[2][1] + p[3][1]) p = [p[2], p[3], p[0], p[1]];
  return p;
}
/** How far the four corners are from a real 85.6 x 54 mm card seen by a phone camera (0 = perfect). */
function shapeError(quad, w, h) {
  const H = homography([[0, 0], [CARD.w, 0], [CARD.w, CARD.h], [0, CARD.h]], quad.map(p => [p[0] - w / 2, p[1] - h / 2])); if (!H) return 9;
  let best = 9;
  for (const f of [.72, .85, 1.05, 1.5]) { // focal length in long sides: phone main camera, then zoomed or cropped
    const F = f * Math.max(w, h), a = [H[0] / F, H[3] / F, H[6]], b = [H[1] / F, H[4] / F, H[7]], na = Math.hypot(...a), nb = Math.hypot(...b);
    best = Math.min(best, Math.abs(Math.log(na / nb)) + Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / na / nb + (f > 1 ? .02 : 0));
  }
  return best;
}
/** Quads made of four long straight lines. Works when the card touches or covers something else. */
function lineQuads(g, dir, W, H) {
  const T = 180, R = Math.ceil(Math.hypot(W, H)), nr = R + 1, acc = new Float32Array(T * nr), cos = [], sin = []; for (let t = 0; t < T; t++) { cos.push(Math.cos(t * Math.PI / 180)); sin.push(Math.sin(t * Math.PI / 180)); }
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const o = y * W + x; if (g[o] < 8) continue; for (let d = -3; d <= 3; d++) { const t = (Math.round(dir[o]) + d + 360) % 180; acc[t * nr + Math.round((x * cos[t] + y * sin[t] + R) / 2)] += Math.min(1, g[o] / 20); } }
  const lines = [];
  for (let n = 0; n < 34; n++) {
    let m = 0, at = -1; for (let i = 0; i < acc.length; i++) if (acc[i] > m) { m = acc[i]; at = i; } if (m < 28) break;
    const t = at / nr | 0, r = at % nr; lines.push({ t, r: r * 2 - R });
    for (let d = -5; d <= 5; d++) { const u = (t + d + 180) % 180, flip = t + d < 0 || t + d >= 180, c = flip ? R - r : r; for (let k = -4; k <= 4; k++) if (c + k >= 0 && c + k < nr) acc[u * nr + c + k] = 0; }
  }
  const turn = (a, b) => { const d = Math.abs(a - b) % 180; return Math.min(d, 180 - d); };
  const meet = (a, b) => { const d = cos[a.t] * sin[b.t] - sin[a.t] * cos[b.t]; return [(a.r * sin[b.t] - b.r * sin[a.t]) / d, (b.r * cos[a.t] - a.r * cos[b.t]) / d]; };
  const pairs = []; for (let i = 0; i < lines.length; i++) for (let j = i + 1; j < lines.length; j++) if (turn(lines[i].t, lines[j].t) < 24) pairs.push([lines[i], lines[j]]);
  const has = (x, y, t) => { x = Math.round(x); y = Math.round(y); if (x < 2 || y < 2 || x > W - 3 || y > H - 3) return 0; for (let v = -1; v <= 1; v++) for (let u = -1; u <= 1; u++) { const o = (y + v) * W + x + u; if (g[o] > 8 && turn(dir[o], t) < 14) return 1; } return 0; };
  const out = [];
  for (let i = 0; i < pairs.length; i++) for (let j = i + 1; j < pairs.length; j++) {
    const [a, b] = pairs[i], [c, d] = pairs[j]; if (turn(a.t, c.t) < 50 || turn(b.t, d.t) < 50 || turn(a.t, d.t) < 50 || turn(b.t, c.t) < 50) continue;
    const q = [meet(a, c), meet(a, d), meet(b, d), meet(b, c)]; if (q.some(p => p[0] < -5 || p[1] < -5 || p[0] > W + 5 || p[1] > H + 5)) continue;
    const s = [0, 1, 2, 3].map(k => dist(q[k], q[(k + 1) % 4])); if (Math.min(...s) < 38 || Math.max(...s) > 3 * Math.min(...s)) continue;
    const e = shapeError(orderCard(q), W, H); if (e > .16) continue;
    let sup = 1; const ln = [a, d, b, c]; for (let k = 0; k < 4; k++) { let n = 0; for (let z = 0; z < 20; z++) { const f = .12 + .04 * z, u = q[k], v = q[(k + 1) % 4]; n += has(u[0] + f * (v[0] - u[0]), u[1] + f * (v[1] - u[1]), ln[k].t); } sup = Math.min(sup, n / 20); }
    if (sup > .55) out.push({ q, s: sup * Math.exp(-((e / .1) ** 2)) });
  }
  return out.sort((x, y) => y.s - x.s).slice(0, 160).map(o => o.q);
}
/** Bank cards have round corners (3.2 mm), paper does not. 1 = all four corners round, 0 = sharp. */
function roundness(rgba, w, h, quad) {
  const M = homography([[0, 0], [CARD.w, 0], [CARD.w, CARD.h], [0, CARD.h]], quad), px = (x, y) => { const [u, v] = apply(M, x, y), a = Math.round(u), b = Math.round(v), s = [0, 0, 0]; if (a < 1 || b < 1 || a > w - 2 || b > h - 2) return null; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) for (let c = 0; c < 3; c++) s[c] += rgba[((b + j) * w + a + i) * 4 + c] / 9; return s; };
  const diff = (a, b) => a && b ? Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) : 0, marks = [];
  for (const [cx, sx] of [[0, 1], [CARD.w, -1]]) for (const [cy, sy] of [[0, 1], [CARD.h, -1]]) {
    const tip = px(cx + sx * .45, cy + sy * .45), out = px(cx - sx * .7, cy - sy * .7), inn = px(cx + sx * 1.7, cy + sy * 1.7), a = diff(tip, inn), b = diff(tip, out); if (a + b > 12) marks.push(a / (a + b));
  }
  return marks.length ? marks.reduce((s, v) => s + v, 0) / marks.length : .5;
}
export function findCard(rgba, w, h) {
  const s = shrink(rgba, w, h, 760), W = s.w, H = s.h; s.ch = s.ch.map(c => boxBlur(boxBlur(c, W, H, 1), W, H, 1));
  const g = new Float32Array(W * H), dir = new Float32Array(W * H);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const o = y * W + x; let m = 0; for (const c of s.ch) { const u = c[o + 1] - c[o - 1], v = c[o + W] - c[o - W], q = Math.hypot(u, v); if (q > m) { m = q; dir[o] = (Math.atan2(v, u) * 180 / Math.PI + 360) % 180; } } g[o] = m; }
  const found = [], tried = [];
  const consider = q => {
    const o = orderCard(q); if (tried.some(z => z.every((c, i) => dist(c, o[i]) < 2.5))) return; tried.push(o);
    const r = snap(s, o, Math.max(5, .03 * Math.sqrt(polyArea(o))), .5); if (!r) return; const err = shapeError(r.quad, W, H); if (err > .3) return;
    const c = { score: r.support * Math.exp(-((err / .12) ** 2)), quad: r.quad, err, support: r.support }, same = found.findIndex(f => f.quad.every((p, i) => dist(p, r.quad[i]) < 6));
    if (same < 0) found.push(c); else if (c.score > found[same].score) found[same] = c;
  };
  for (const t of [7, 13, 24, 42]) {
    const e = new Uint8Array(W * H);
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const o = y * W + x; if (g[o] > t) e[o] = e[o - 1] = e[o + 1] = e[o - W] = e[o + W] = 1; }
    for (const want of [1, 0]) {
      const { id, parts } = label(e, W, H, want);
      for (let n = 1; n < parts.length; n++) {
        const p = parts[n], bw = p.x1 - p.x0, bh = p.y1 - p.y0;
        if (bw * bh < .012 * W * H || bw < 40 || bh < 40 || (bw > .97 * W && bh > .97 * H)) continue;
        const pts = [];
        for (let y = p.y0; y <= p.y1; y++) { let a = -1, b = -1; for (let x = p.x0; x <= p.x1; x++) if (id[y * W + x] === n) { if (a < 0) a = x; b = x; } if (a >= 0) pts.push([a, y], [b, y]); }
        const hu = hull(pts); if (hu.length < 4) continue;
        const q = toQuad(hu), area = polyArea(q); if (area > .01 * W * H && area > .86 * polyArea(hu)) consider(q);
      }
    }
  }
  lineQuads(g, dir, W, H).forEach(consider);
  let best = null; const top = found.sort((a, b) => b.score - a.score).slice(0, 30);
  for (const c of top) { const quad = refineCard(rgba, w, h, c.quad.map(p => p.map(v => (v + .5) * s.k - .5))), round = roundness(rgba, w, h, quad), err = shapeError(quad, w, h), score = c.support * Math.exp(-((err / .07) ** 2)) * (.25 + .75 * Math.min(1, round / .7)); globalThis.CAND?.push({ score, quad, round, err, support: c.support }); if (!best || score > best.score) best = { score, quad, round, err, support: c.support }; }
  return best && best.score > .35 && best.round > .62 ? best : null;
}
/** Final corner position from the full-size photo. Also used after a person drags a corner. */
export function refineCard(rgba, w, h, quad, reachMm = 1.6) {
  const q = orderCard(quad), mm = Math.sqrt(polyArea(q) / (CARD.w * CARD.h)), k = Math.max(1, Math.floor(mm / 8));
  const xs = q.map(p => p[0]), ys = q.map(p => p[1]), m = 4 * mm, x0 = Math.max(0, Math.floor(Math.min(...xs) - m)), y0 = Math.max(0, Math.floor(Math.min(...ys) - m)), x1 = Math.min(w, Math.ceil(Math.max(...xs) + m)), y1 = Math.min(h, Math.ceil(Math.max(...ys) + m)), W = x1 - x0, H = y1 - y0;
  if (W < 20 || H < 20) return q;
  const ch = [0, 1, 2].map(c => { const a = new Float32Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) a[y * W + x] = rgba[((y + y0) * w + x + x0) * 4 + c]; return boxBlur(boxBlur(a, W, H, k), W, H, k); });
  const r = snap({ ch, w: W, h: H }, q.map(p => [p[0] - x0, p[1] - y0]), reachMm * mm, Math.max(.5, mm / 16));
  if (!r) return q;
  const out = r.quad.map(p => [p[0] + x0, p[1] + y0]);
  return out.every((p, i) => dist(p, q[i]) < 4 * mm) ? out : q;
}

// ---------- the letters ----------
function flatten(gray, w, h, toPhoto, W, H) {
  const out = new Float32Array(W * H), ok = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const d = toPhoto[6] * x + toPhoto[7] * y + toPhoto[8], u = (toPhoto[0] * x + toPhoto[1] * y + toPhoto[2]) / d, v = (toPhoto[3] * x + toPhoto[4] * y + toPhoto[5]) / d;
    if (d > 0 && u >= 0 && v >= 0 && u < w - 1 && v < h - 1) { const a = u | 0, b = v | 0, f = u - a, g = v - b, o = b * w + a; out[y * W + x] = (gray[o] * (1 - f) + gray[o + 1] * f) * (1 - g) + (gray[o + w] * (1 - f) + gray[o + w + 1] * f) * g; ok[y * W + x] = 1; }
  }
  return { img: out, ok };
}
function ink(img, ok, W, H, K, cardBox) {
  const q = boxBlur(img, W, H, K > 24 ? 1 : 0), r = Math.max(4, Math.round(1.1 * K)), s = Math.round(.5 * K);
  const lo = boxBlur(extreme(q, W, H, r, 1), W, H, s), hi = boxBlur(extreme(q, W, H, r, -1), W, H, s), mean = boxBlur(q, W, H, Math.round(1.6 * K)), m = new Uint8Array(W * H), light = new Uint8Array(W * H);
  const okf = extreme(Float32Array.from(ok), W, H, Math.round(.8 * K), 1);
  for (let i = 0; i < W * H; i++) {
    const d = hi[i] - lo[i]; if (d < 45 || !okf[i]) continue;
    const mid = lo[i] + .5 * d; if (mean[i] >= mid) m[i] = q[i] < mid ? 1 : 0; else { m[i] = q[i] > mid ? 1 : 0; light[i] = 1; }
  }
  const [a, b, c, d] = cardBox; // blank out the card itself
  const inv = homography([a, b, c, d], [[0, 0], [CARD.w, 0], [CARD.w, CARD.h], [0, CARD.h]]);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (m[y * W + x]) { const [u, v] = apply(inv, x, y); if (u > -1.2 && v > -1.2 && u < CARD.w + 1.2 && v < CARD.h + 1.2) m[y * W + x] = 0; }
  return { m, light, lo, hi };
}
function letters(mask, img, lo, hi, W, H, K) {
  const { id, parts } = label(mask, W, H, 1), out = [];
  for (let n = 1; n < parts.length; n++) {
    const p = parts[n], w = p.x1 - p.x0 + 1, h = p.y1 - p.y0 + 1;
    if (h < .4 * K || h > 14 * K || w > 25 * h || h > 7 * w || p.a < .12 * w * h) continue;
    // ink differs clearly from what is right around it; shadows and wood grain fade in slowly
    let si = 0, so = 0, no = 0, sc = 0; for (let y = Math.max(0, p.y0 - 1); y <= Math.min(H - 1, p.y1 + 1); y++) for (let x = Math.max(0, p.x0 - 1); x <= Math.min(W - 1, p.x1 + 1); x++) { const i = y * W + x; if (id[i] === n) { si += img[i]; sc += hi[i] - lo[i]; } else if (!mask[i]) { so += img[i]; no++; } }
    const step = Math.abs(si / p.a - so / Math.max(1, no)); if (no && (step < 16 || step < .3 * sc / p.a)) continue;
    out.push({ ...p, n, w, h, cx: (p.x0 + p.x1) / 2, cy: (p.y0 + p.y1) / 2 });
  }
  return { id, parts: out };
}
function grid(parts, cell) {
  const g = new Map(); parts.forEach((p, i) => { const k = `${p.cx / cell | 0},${p.cy / cell | 0}`; (g.get(k) ?? g.set(k, []).get(k)).push(i); });
  return (x, y, r) => { const o = []; for (let v = (y - r) / cell | 0; v <= (y + r) / cell | 0; v++) for (let u = (x - r) / cell | 0; u <= (x + r) / cell | 0; u++) { const a = g.get(`${u},${v}`); if (a) o.push(...a); } return o; };
}
function textAngle(parts, K) {
  const ps = parts.filter(p => Math.max(p.w, p.h) < 7 * K && p.w < 3 * p.h), near = grid(ps, 4 * K), hist = new Float64Array(180);
  for (const p of ps) {
    const s = Math.max(p.w, p.h); let best = null, bd = 2.2 * s;
    for (const j of near(p.cx, p.cy, 2.2 * s)) { const q = ps[j], z = Math.max(q.w, q.h) / s; if (q === p || z < .6 || z > 1.7) continue; const d = Math.hypot(q.cx - p.cx, q.cy - p.cy); if (d < bd) { bd = d; best = q; } }
    if (best) hist[(Math.round(Math.atan2(best.cy - p.cy, best.cx - p.cx) * 180 / Math.PI) + 360) % 180]++;
  }
  const sm = Array.from(hist, (_, i) => { let s = 0; for (let d = -8; d <= 8; d++) s += hist[(i + d + 180) % 180] * (1 - Math.abs(d) / 9); return s; }), top = sm.indexOf(Math.max(...sm));
  // refine: along the true direction the letter bottoms pile up on few rows
  const score = a => { const c = Math.cos(a), s = Math.sin(a), h = new Map(); for (const p of ps) { const y = Math.round((-s * p.cx + c * p.cy + .5 * (Math.abs(s) * p.w + Math.abs(c) * p.h)) / (.15 * K)); h.set(y, (h.get(y) ?? 0) + 1); } let t = 0; for (const v of h.values()) t += v * v; return t; };
  let ba = top, bs = -1; for (let d = -9; d <= 9; d += .25) { const v = score((top + d) * Math.PI / 180); if (v > bs) { bs = v; ba = top + d; } }
  return ba > 90 ? ba - 180 : ba;
}
function group(parts) {
  const par = parts.map((_, i) => i), find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; }, order = parts.map((_, i) => i).sort((a, b) => parts[a].x0 - parts[b].x0);
  for (let a = 0; a < order.length; a++) {
    const p = parts[order[a]]; let best = -1, bg = Infinity;
    for (let b = a + 1; b < order.length; b++) {
      const q = parts[order[b]], gap = q.x0 - p.x1, big = Math.max(p.h, q.h), small = Math.min(p.h, q.h);
      if (gap > 1.3 * p.h * 1.9) break;
      if (gap > 1.3 * big || big > 2.1 * small || gap < -.5 * small) continue;
      const over = Math.min(p.y1, q.y1) - Math.max(p.y0, q.y0) + 1; if (over < .6 * small) continue;
      if (gap < bg) { bg = gap; best = order[b]; }
    }
    if (best >= 0) par[find(order[a])] = find(best);
  }
  const g = new Map(); parts.forEach((p, i) => { const r = find(i); (g.get(r) ?? g.set(r, []).get(r)).push(p); }); return [...g.values()];
}
function measureLine(ps, id, W, K) {
  // the photo may be upside down: read the line from both sides, tall letters stick out on one of them
  const bits = slices(ps, id, W), a = oneWay(bits, K), b = oneWay(bits.map(([x, y0, y1]) => [x, -y1, -y0]), K);
  if (!a || !b) return a ?? b;
  const up = a.tall - b.tall; // letters stick out more often above the line (b, d, h, l) than below it (g, p, y)
  const best = a.vote >= b.vote ? a : b, mixed = [a, b].filter(r => r.kind === "mixed");
  if (!mixed.length) return { ...best, up };
  return { ...(mixed.length === 2 ? (a.size < b.size * .8 ? a : b.size < a.size * .8 ? b : best) : mixed[0].size < best.size * 1.1 ? mixed[0] : best), kind: "mixed", up };
}
function slices(ps, id, W) {
  // touching letters form one wide part: cut it into letter-sized slices
  const bits = [];
  for (const p of ps) {
    if (p.w <= 1.5 * p.h) { bits.push([p.cx, p.y0, p.y1 + 1]); continue; }
    const n = Math.round(p.w / (.55 * p.h)), s = p.w / n;
    for (let i = 0; i < n; i++) { let a = Infinity, b = -1; for (let y = p.y0; y <= p.y1; y++) for (let x = Math.floor(p.x0 + i * s); x < p.x0 + (i + 1) * s; x++) if (id[y * W + x] === p.n) { if (y < a) a = y; if (y > b) b = y; } if (b >= 0) bits.push([p.x0 + (i + .5) * s, a, b + 1]); }
  }
  return bits;
}
function oneWay(bits, K) {
  const typical = median(bits.map(b => b[2] - b[1])), use = bits.filter(b => b[2] - b[1] > .45 * typical);
  if (use.length < 4) return null;
  // baseline: the straight line most letter bottoms sit on
  let vote = [], tol = Math.max(1, .07 * typical);
  for (let i = 0; i < use.length; i += Math.ceil(use.length / 25)) for (let j = 0; j < use.length; j += Math.ceil(use.length / 25)) {
    const dx = use[j][0] - use[i][0]; if (dx < 2 * typical && !(i === j)) continue; const s = i === j ? 0 : (use[j][2] - use[i][2]) / dx; if (Math.abs(s) > .06) continue;
    const v = use.filter(b => Math.abs(b[2] - use[i][2] - s * (b[0] - use[i][0])) < tol); if (v.length > vote.length) { vote = v; vote.s = s; vote.o = median(v.map(b => b[2] - s * b[0])); }
  }
  if (vote.length < 3 || vote.length < .35 * use.length) return null;
  const hs = use.map(b => vote.s * b[0] + vote.o - b[1]).filter(v => v > .4 * typical), bin = Math.max(.5, .02 * typical), hist = new Float64Array(Math.ceil(3 * typical / bin) + 8);
  for (const v of hs) { const c = v / bin; for (let i = Math.max(0, Math.floor(c - 4)); i < Math.min(hist.length, c + 5); i++) hist[i] += Math.exp(-(((i - c) / 1.8) ** 2) / 2); }
  let top = hist.indexOf(Math.max(...hist)); const peak = (a, b) => { let k = -1; for (let i = Math.max(1, Math.round(a)); i <= Math.min(hist.length - 2, Math.round(b)); i++) if (hist[i] >= hist[i - 1] && hist[i] >= hist[i + 1] && (k < 0 || hist[i] > hist[k])) k = i; return k; };
  let kind = "single"; const below = peak(top / 1.6, top / 1.24);
  if (below > 0 && hist[below] > .3 * hist[top] && hs.filter(v => Math.abs(v / bin - below) < .08 * below).length >= 2) { top = below; kind = "mixed"; } else if (hs.filter(v => v > 1.27 * top * bin && v < 1.75 * top * bin).length >= Math.max(2, .06 * hs.length)) kind = "mixed";
  const tall = hs.filter(v => v > 1.27 * top * bin && v < 1.75 * top * bin).length;
  const near = hs.filter(v => Math.abs(v / bin - top) < Math.max(1.5, .07 * top)), size = near.reduce((s, v) => s + v, 0) / near.length / K;
  return { size, kind, n: use.length, share: near.length / hs.length, vote: vote.length, tall };
}

export const BIAS = .966; // set from the tuning photos, see eval/
/**
 * @param quad corners of the card in the photo
 * @returns lines of text, each with xMm (height of a small "x" in mm) and its outline in photo pixels
 */
export function measure(rgba, w, h, quad, { maxPixels = 14e6 } = {}) {
  const cardMm = [[0, 0], [CARD.w, 0], [CARD.w, CARD.h], [0, CARD.h]], q = orderCard(quad), toMm = homography(q, cardMm), toPx = homography(cardMm, q), pxPerMm = Math.sqrt(polyArea(q) / (CARD.w * CARD.h));
  const gray = new Float32Array(w * h); for (let i = 0; i < w * h; i++) gray[i] = .3 * rgba[4 * i] + .59 * rgba[4 * i + 1] + .11 * rgba[4 * i + 2];
  // part of the photo in mm, at most 16 cm away from the card
  const lim = 160, corners = []; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const x = w * i / 8, y = h * j / 8; if (toMm[6] * x + toMm[7] * y + toMm[8] > .05 * (toMm[6] * q[0][0] + toMm[7] * q[0][1] + toMm[8])) corners.push(apply(toMm, x, y).map((v, k) => Math.max(-lim, Math.min((k ? CARD.h : CARD.w) + lim, v)))); }
  const look = (deg, K) => {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), rot = corners.map(([x, y]) => [c * x + s * y, -s * x + c * y]), x0 = Math.min(...rot.map(p => p[0])), y0 = Math.min(...rot.map(p => p[1])), W = Math.ceil((Math.max(...rot.map(p => p[0])) - x0) * K), H = Math.ceil((Math.max(...rot.map(p => p[1])) - y0) * K);
    const back = [c / K, -s / K, c * x0 - s * y0, s / K, c / K, s * x0 + c * y0, 0, 0, 1], M = mul(toPx, back), f = flatten(gray, w, h, M, W, H), box = cardMm.map(([x, y]) => [(c * x + s * y - x0) * K, (-s * x + c * y - y0) * K]), k = ink(f.img, f.ok, W, H, K, box);
    return { W, H, M, K, img: f.img, ...k };
  };
  const span = [0, 1].map(k => Math.max(...corners.map(p => p[k])) - Math.min(...corners.map(p => p[k]))), fit = Math.sqrt(maxPixels / (span[0] * span[1]));
  const k1 = Math.min(pxPerMm, fit, 12), a = look(0, k1), first = letters(a.m, a.img, a.lo, a.hi, a.W, a.H, k1); if (first.parts.length < 4) return { lines: [], pxPerMm, angle: 0 };
  const angle = textAngle(first.parts, k1), K = Math.min(1.5 * pxPerMm, fit), b = look(angle, K), L = letters(b.m, b.img, b.lo, b.hi, b.W, b.H, K), lines = [];
  for (const g of group(L.parts)) {
    const width = Math.max(...g.map(p => p.x1)) - Math.min(...g.map(p => p.x0)); if (g.length < 3 && width < 5 * g[0].h) continue;
    const r = measureLine(g, L.id, b.W, K); if (!r || r.share < .25) continue;
    const x0 = Math.min(...g.map(p => p.x0)), x1 = Math.max(...g.map(p => p.x1)), y0 = Math.min(...g.map(p => p.y0)), y1 = Math.max(...g.map(p => p.y1)), box = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(p => apply(b.M, ...p));
    if (r.n < 5 || r.size < .3) continue; // specks and scraps
    lines.push({ box, local: Math.sqrt(polyArea(box) / ((x1 - x0) * (y1 - y0))) * K, letterMm: r.size * BIAS, capitals: r.kind === "single", letters: r.n, share: r.share, up: r.up ?? 0, at: [x0, y0, x1, y1].map(v => v / K) });
  }
  // a short line may hold no tall letter by chance: lines of the same size next to it settle whether it is capitals
  const same = (l, m) => m !== l && Math.abs(m.letterMm / l.letterMm - 1) < .07 && m.at[0] < l.at[2] + 8 && m.at[2] > l.at[0] - 8 && Math.min(Math.abs(m.at[1] - l.at[3]), Math.abs(l.at[1] - m.at[3]), Math.abs(m.at[1] - l.at[1])) < 2.5 * l.letterMm;
  const caps = lines.map(l => { if (!l.capitals || l.letters >= 30) return l.capitals; const near = lines.filter(m => same(l, m)), lower = near.filter(m => !m.capitals).reduce((t, m) => t + m.letters, 0), upper = near.filter(m => m.capitals).reduce((t, m) => t + m.letters, l.letters); return lower < upper; });
  lines.forEach((l, i) => { l.capitals = caps[i]; l.xMm = l.capitals ? l.letterMm * .72 : l.letterMm; l.xPx = l.xMm * l.local; l.sharp = l.xPx >= 9; delete l.local; delete l.at; });
  if (lines.reduce((t, l) => t + l.up, 0) < 0) for (const l of lines) l.box = [l.box[2], l.box[3], l.box[0], l.box[1]]; // photo is upside down
  return { lines, pxPerMm, angle };
}

/** The smallest print worth reporting: enough letters, and either a long line or a second line of the same size. */
export function smallest(lines) {
  const ok = lines.filter(l => l.sharp && l.letters >= 10 && (l.letters >= 25 || lines.some(m => m !== l && m.letters >= 8 && Math.abs(m.letterMm / l.letterMm - 1) < .1)));
  return ok.length ? ok.reduce((a, b) => b.xMm < a.xMm ? b : a) : null;
}

/** Is there print that looks smaller than the given size but is too blurred to measure? */
export const blurredSmaller = (lines, xMm) => lines.filter(l => !l.sharp && l.letters >= 12 && l.share > .4 && l.xMm < xMm * .95).length > 0;

// ---------- what the size means ----------
const FLUENT = .2 * Math.PI / 180; // smallest comfortable letter: x-height of 0.2 degrees
/** Farthest distance in cm for comfortable reading; acuity 1 = 20/20, 0.5 = 20/40 */
export const readingDistance = (xMm, acuity = 1) => xMm / Math.tan(FLUENT / acuity) / 10;
export const ERROR = .08; // share of the size that the photo cannot settle, from the evaluation
export function verdict(xMm, limit) { return xMm < limit * (1 - ERROR) ? "below" : xMm > limit * (1 + ERROR) ? "above" : "close"; }
