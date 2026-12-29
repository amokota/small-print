"""Makes phone-like photos of labels with a bank card. The true letter size of every line is known."""
import json, sys
from pathlib import Path
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont

FONTS = {"tune": ["arial", "times", "verdana", "calibri", "georgia", "arialbd"], "test": ["segoeui", "tahoma", "trebuc", "cambria", "constan", "corbel", "calibrib"]}
WORDS = "ingredients water sugar wheat flour salt contains milk may contain traces of nuts store in a cool dry place best before see lid Take one tablet daily with food keep out reach children içindekiler şeker buğday süt yağ serin yerde saklayınız Zutaten Zucker Wasser enthält Milch conserver au frais agua azúcar puede contener".split()
K = 20  # label pixels per mm

def label(g, split):
    w, h = int(g.uniform(90, 170)), int(g.uniform(80, 150)); paper = g.integers(215, 256, 3); img = Image.new("RGB", (w * K, h * K), tuple(int(v) for v in paper)); d = ImageDraw.Draw(img); y = 4.0; truth = []
    base = float(g.uniform(.7, 2.2))
    while y < h - 6:
        n = int(g.integers(2, 6)); x_mm = float(np.clip(base * g.choice([1, 1, 1, 1.5, 2.4]) * g.uniform(.9, 1.1), .6, 5)); path = "C:/Windows/Fonts/" + ("cambria.ttc" if (f := str(g.choice(FONTS[split]))) == "cambria" else f + ".ttf")
        big = ImageFont.truetype(path, 1000).getbbox("x"); big = big[3] - big[1]; px = round(x_mm * K / big * 1000); font = ImageFont.truetype(path, px); x_mm = px * big / 1000 / K; caps = g.random() < .12; inv = g.random() < .18
        ink = tuple(int(v) for v in g.integers(0, 90, 3)); fill = ink; H = px / K * 1.25; box = n * H + 2
        if y + box > h - 2: break
        if inv: d.rectangle([2 * K, y * K, (w - 2) * K, (y + box) * K], fill=ink); fill = tuple(int(v) for v in g.integers(225, 256, 3))
        yy = y + 1
        for _ in range(n):
            s = ""; lim = (w - 8) * K * g.uniform(.5, 1)
            while True:
                t = (s + " " + (str(g.choice(WORDS)) if g.random() < .93 else str(g.integers(1, 999)))).strip()
                if d.textlength(t.upper() if caps else t, font=font) > lim: break
                s = t
            if not s: break
            s = s.upper() if caps else s; d.text((4 * K, yy * K), s, font=font, fill=fill); b = d.textbbox((4 * K, yy * K), s, font=font); truth.append(dict(x=x_mm, box=[v / K for v in b], caps=caps, inv=bool(inv), n=len(s.replace(" ", "")))); yy += H
        y += box + g.uniform(1, 4)
    return np.array(img)[..., ::-1].copy(), truth, w, h

def card(g):
    W, H = 1712, 1080; a, b = g.integers(10, 250, (2, 3)); t = np.linspace(0, 1, W)[None, :, None]; c = (a * (1 - t) + b * t) * np.ones((H, 1, 1)); c = c.astype(np.uint8).copy()
    for _ in range(int(g.integers(0, 4))): cv2.circle(c, (int(g.integers(0, W)), int(g.integers(0, H))), int(g.integers(100, 700)), tuple(int(v) for v in g.integers(0, 256, 3)), -1 if g.random() < .5 else 12, cv2.LINE_AA)
    if g.random() < .7:
        cv2.rectangle(c, (180, 380), (400, 550), (120, 190, 215), -1); cv2.putText(c, "1234 5678 9012 3456", (180, 720), 0, 3, (240, 240, 240) if c.mean() < 140 else (30, 30, 30), 7, cv2.LINE_AA); cv2.putText(c, "A CUSTOMER", (180, 960), 0, 2, (230, 230, 230) if c.mean() < 140 else (30, 30, 30), 5, cv2.LINE_AA)
    elif g.random() < .5: c[110:350] = 20
    m = np.zeros((H, W), np.uint8); r = int(3.18 * 20); cv2.rectangle(m, (r, 0), (W - r, H), 255, -1); cv2.rectangle(m, (0, r), (W, H - r), 255, -1)
    for x in (r, W - r - 1):
        for y in (r, H - r - 1): cv2.circle(m, (x, y), r, 255, -1)
    return c, m

def photo(seed, split, tilt=25, own=None):
    g = np.random.default_rng(seed); L, truth, w, h = own["label"] if own else label(g, split); P = 3000, 4000; pad = 130; k = 20
    # table (mm plane, label at 0,0) seen by a phone camera
    turn = np.deg2rad(g.normal(0, 6) + g.choice([0, 0, 0, 90, 180])); cw, ch = 85.6, 53.98; ca = turn * 0 + np.deg2rad(g.normal(0, 8) + g.choice([0, 0, 90])); hw, hh = [(abs(np.cos(ca)) * cw + abs(np.sin(ca)) * ch) / 2, (abs(np.sin(ca)) * cw + abs(np.cos(ca)) * ch) / 2]
    side = g.integers(0, 3)
    if own: turn, ca, side, hw, hh = .05, -.06, 0, cw / 2, ch / 2
    c0 = [np.array([w / 2 + g.uniform(-10, 10), h + hh + g.uniform(-3, 14)]), np.array([w / 2 + g.uniform(-10, 10), -hh - g.uniform(-3, 14)]), np.array([w + hw + g.uniform(-3, 14), h / 2])][side]
    pts = np.array([[0, 0], [w, 0], [w, h], [0, h], *(c0 + [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]])]); mid = (pts.min(0) + pts.max(0)) / 2; ext = np.linalg.norm(pts - mid, axis=1).max()
    F = .74 * 4000; R = cv2.Rodrigues(np.array([0, 0, turn]))[0]; ax = g.uniform(0, 2 * np.pi); T = cv2.Rodrigues(np.deg2rad(g.uniform(0, tilt)) * np.array([np.cos(ax), np.sin(ax), 0]))[0]; Z = F * ext / 1700 * (.93 if own else g.uniform(1.0, 1.3)); RT = T @ R; Km = np.array([[F, 0, P[0] / 2], [0, F, P[1] / 2], [0, 0, 1]])
    table = Km @ np.column_stack([RT[:, 0], RT[:, 1], RT @ np.array([-mid[0], -mid[1], 0]) + [0, 0, Z]])  # mm -> photo
    tex = g.integers(40, 215, 3).astype(np.float32); tex = np.float32([132, 160, 184]) if own else tex; n = cv2.resize(g.normal(0, 1, (60, 6)).astype(np.float32), (900, 1200), interpolation=cv2.INTER_CUBIC) + .5 * cv2.resize(g.normal(0, 1, (300, 200)).astype(np.float32), (900, 1200)); bg = np.clip(tex + n[..., None] * g.uniform(2, 28), 0, 255).astype(np.uint8); out = cv2.resize(bg, P, interpolation=cv2.INTER_LINEAR)
    def paste(img, H, mask=None):
        s = 1.0; M = H; sc = np.sqrt(abs(np.linalg.det(table[:2, :2]))) / table[2, 2] / k
        if sc < .8: img = cv2.GaussianBlur(img, (0, 0), .45 / sc)
        mask = np.full(img.shape[:2], 255, np.uint8) if mask is None else mask; a = cv2.warpPerspective(mask, M, P, flags=cv2.INTER_LINEAR)[..., None] / 255.; sh = cv2.warpPerspective(cv2.GaussianBlur(cv2.copyMakeBorder(mask, 60, 60, 60, 60, cv2.BORDER_CONSTANT), (0, 0), 18), M @ np.array([[1, 0, -50], [0, 1, -45], [0, 0, 1.]]), P)[..., None] / 255.
        o = out * (1 - .35 * sh * (1 - a)); return (o * (1 - a) + cv2.warpPerspective(img, M, P, flags=cv2.INTER_LINEAR) * a)
    out = paste(L, table @ np.diag([1 / k, 1 / k, 1])); ci, cm = card(g); c, s = np.cos(ca), np.sin(ca); Cm = np.array([[c, -s, c0[0]], [s, c, c0[1]], [0, 0, 1]]) @ np.array([[1, 0, -cw / 2], [0, 1, -ch / 2], [0, 0, 1]]); out = paste(ci, table @ Cm @ np.diag([1 / k, 1 / k, 1]), cm)
    yy, xx = np.mgrid[0:P[1], 0:P[0]] / 4000; out = out * (g.uniform(.65, 1.05) * (1 + g.uniform(-.35, .35) * (xx - .4) + g.uniform(-.35, .35) * (yy - .5)))[..., None] * (1 + g.uniform(-.07, .07, 3))
    out = cv2.GaussianBlur(out.astype(np.float32), (0, 0), g.uniform(.6, 1.9)); out += cv2.resize(g.normal(0, g.uniform(1, 5), (2000, 1500, 3)).astype(np.float32), P); out = cv2.imdecode(cv2.imencode(".jpg", np.clip(out, 0, 255).astype(np.uint8), [1, 88])[1], 1)
    q = cv2.perspectiveTransform(np.float32([[[0, 0], [cw, 0], [cw, ch], [0, ch]]]), table @ Cm)[0]
    return out, dict(lines=truth, table=table.tolist(), card=q.tolist(), seed=seed)
