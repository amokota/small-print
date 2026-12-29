"""Makes site/example.jpg: an invented food label with a card next to it."""
import cv2, numpy as np
from PIL import Image, ImageDraw, ImageFont
from photos import K, photo

w, h = 110, 74; img = Image.new("RGB", (w * K, h * K), (246, 243, 234)); d = ImageDraw.Draw(img); truth = []
def text(x, y, s, x_mm, name="segoeui", fill=(35, 32, 30)):
    path = f"C:/Windows/Fonts/{name}.ttf"; b = ImageFont.truetype(path, 1000).getbbox("x"); f = ImageFont.truetype(path, round(x_mm * K / (b[3] - b[1]) * 1000)); d.text((x * K, y * K), s, font=f, fill=fill); truth.append((s, x_mm))
d.rectangle([0, 0, w * K, 21 * K], fill=(31, 77, 58)); text(6, 2, "Hazelnut biscuits", 4.2, "georgia", (246, 243, 234)); text(6, 13.5, "Baked with whole wheat flour", 1.7, "segoeui", (246, 243, 234))
for i, s in enumerate(["Ingredients: whole wheat flour, sugar, hazelnuts 14%, sunflower oil, skimmed", "milk powder, glucose syrup, raising agents (sodium and ammonium carbonates),", "salt, emulsifier (soya lecithin), natural flavouring. May contain traces of", "sesame, egg and other nuts. For allergens see ingredients in the list above."]): text(6, 25 + i * 3.5, s, .92)
for i, s in enumerate(["Store in a cool, dry place away from direct sunlight.", "Once opened, close the pack and eat within one week.", "Best before: see the date on the back of the pack."]): text(6, 42 + i * 4.8, s, 1.4)
text(6, 62, "Net weight 180 g", 2.6, "segoeuib")
if __name__ == "__main__":
    out, _ = photo(4, "tune", 12, {"label": (np.array(img)[..., ::-1].copy(), [], w, h)}); cv2.imwrite("site/example.jpg", out, [1, 82]); print(truth)
