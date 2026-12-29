// node measure.mjs <raw rgba file> <w> <h>  -> JSON
import { readFileSync } from "node:fs"; import { findCard, measure, smallest } from "../site/core.js";
const [, , f, w, h] = process.argv, b = readFileSync(f), px = new Uint8ClampedArray(b.buffer, b.byteOffset, b.length), t = Date.now(), c = findCard(px, +w, +h), t1 = Date.now();
const r = c ? measure(px, +w, +h, c.quad) : { lines: [] }; console.log(JSON.stringify({ card: c, ...r, small: smallest(r.lines)?.xMm ?? null, ms: [t1 - t, Date.now() - t1] }));
