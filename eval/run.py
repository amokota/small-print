"""python eval/run.py tune|test <first seed> <count>: letter sizes from the photo against the truth"""
import json, os, subprocess, sys, tempfile
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import cv2, numpy as np
sys.path.insert(0, str(Path(__file__).parent)); from photos import photo
HERE = Path(__file__).parent

def one(a):
    seed, split, keep = a; cv2.setNumThreads(1); img, t = photo(seed, split); h, w = img.shape[:2]; fd, p = tempfile.mkstemp(); os.close(fd)
    try:
        cv2.cvtColor(img, cv2.COLOR_BGR2RGBA).tofile(p); r = json.loads(subprocess.run(["node", str(HERE / "measure.mjs"), p, str(w), str(h)], capture_output=True, text=True, check=True).stdout)
    finally: os.unlink(p)
    if keep: cv2.imwrite(f"{keep}/{seed}.jpg", cv2.resize(img, None, fx=.25, fy=.25, interpolation=cv2.INTER_AREA))
    out = dict(seed=seed, ms=r["ms"], card=None, lines=[], total=len(t["lines"]), hit=[], extra=0)
    if not r["card"]: out["hit"] = 0; return out
    mm = np.sqrt(cv2.contourArea(np.float32(t["card"])) / (85.6 * 53.98)); q, T = np.array(r["card"]["quad"]), np.array(t["card"]); out["card"] = float(min(np.abs(np.linalg.norm(q - np.roll(T, k, 0), axis=1)).max() for k in range(4)) / mm); inv = np.linalg.inv(np.array(t["table"]))
    for l in r["lines"]:
        c = cv2.perspectiveTransform(np.float32([l["box"]]), inv)[0].mean(0); hit = [i for i, z in enumerate(t["lines"]) if z["box"][0] - 1 < c[0] < z["box"][2] + 1 and z["box"][1] - .3 * z["x"] < c[1] < z["box"][3] + .3 * z["x"]]
        if not hit: out["extra"] += 1; out.setdefault("extras", []).append([round(l["xMm"], 2), l["letters"], l["sharp"], [round(float(v)) for v in c]]); continue
        i = min(hit, key=lambda i: abs((t["lines"][i]["box"][1] + t["lines"][i]["box"][3]) / 2 - c[1])); z = t["lines"][i]; out["hit"].append(i); out["lines"].append(dict(true=z["x"], got=l["xMm"], caps=z["caps"], said_caps=l["capitals"], inv=z["inv"], px=l["xPx"], sharp=l["sharp"], n=l["letters"]))
    out["hit"] = len(set(out["hit"])); out["small"] = r["small"]; return out

def report(R):
    L = [dict(l, seed=r["seed"]) for r in R if r["card"] is not None and r["card"] < 2 for l in r["lines"]]; e = lambda z: np.array([l["got"] / l["true"] - 1 for l in z]); c = [r["card"] for r in R if r["card"] is not None]
    def row(name, z):
        if not z: return
        v = e(z); print(f"{name:24s} lines {len(z):4d}  bias {np.median(v):+.3f}  median error {np.median(abs(v)):.3f}  90% within {np.quantile(abs(v), .9):.3f}  off by over 20%: {np.mean(abs(v) > .2):.3f}")
    print(f"photos {len(R)}  card found {len(c)}  wrong card {sum(x > 2 for x in c)}  corner error median {np.median(c):.2f} mm"); print(f"lines found {sum(r['hit'] for r in R)} of {sum(r['total'] for r in R)}, extra {sum(r['extra'] for r in R)}; seconds per photo {np.median([sum(r['ms']) for r in R]) / 1000:.1f}")
    ok = [l for l in L if l["sharp"]]; row("sharp enough", ok); row("too small for the photo", [l for l in L if not l["sharp"]]); row("small letters", [l for l in ok if not l["caps"]]); row("capitals", [l for l in ok if l["caps"]]); row("light on dark", [l for l in ok if l["inv"]])
    for a, b in ((.5, .9), (.9, 1.2), (1.2, 2), (2, 6)): row(f"true x {a}-{b} mm", [l for l in ok if a <= l["true"] < b])
    small = [r["small"] / min(l["true"] for l in r["lines"] if l["sharp"] and l["n"] >= 10) - 1 for r in R if r.get("small") and any(l["sharp"] and l["n"] >= 10 for l in r["lines"])]
    if small: print(f"smallest print per photo: median error {np.median(np.abs(small)):.3f}  within 10%: {np.mean(np.abs(small) < .1):.3f} of {len(small)}")
    print("capitals told apart", round(np.mean([l["caps"] == l["said_caps"] for l in ok]), 3)); return ok

if __name__ == "__main__":
    split, first, count = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]); keep = sys.argv[4] if len(sys.argv) > 4 else None
    with ProcessPoolExecutor(5) as ex: R = list(ex.map(one, [(first + i, split, keep) for i in range(count)]))
    Path("reports").mkdir(exist_ok=True); json.dump(R, open(f"reports/{split}_{first}.json", "w")); ok = report(R); print("worst", sorted([(round(l["got"] / l["true"], 2), round(l["true"], 2), l["seed"], l["caps"]) for l in ok], key=lambda z: -abs(z[0] - 1))[:12]); print("no card / wrong card", [(r["seed"], r["card"] and round(r["card"], 1)) for r in R if r["card"] is None or r["card"] > 2])
