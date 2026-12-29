"""python -m pytest: runs the browser code in Node on photos whose letter sizes are known."""
import json, subprocess, sys
from pathlib import Path
import cv2, numpy as np, pytest
ROOT = Path(__file__).parents[1]; sys.path.insert(0, str(ROOT / "eval")); from photos import photo

def js(code): return json.loads(subprocess.run(["node", "--input-type=module", "-e", f'import * as c from "{(ROOT / "site/core.js").as_uri()}"; console.log(JSON.stringify({code}))'], capture_output=True, text=True, check=True).stdout)
def measure(img, tmp_path):
    f = tmp_path / "p.raw"; cv2.cvtColor(img, cv2.COLOR_BGR2RGBA).tofile(f); return json.loads(subprocess.run(["node", str(ROOT / "eval/measure.mjs"), str(f), str(img.shape[1]), str(img.shape[0])], capture_output=True, text=True, check=True).stdout)

@pytest.fixture(scope="module")
def example(tmp_path_factory): return measure(cv2.imread(str(ROOT / "site/example.jpg")), tmp_path_factory.mktemp("e"))
def test_every_line_of_the_example(example):
    got = [l["xMm"] for l in example["lines"]]; want = [4.2, 1.7, .92, .92, .92, .92, 1.4, 1.4, 1.4, 2.6]
    assert len(got) == len(want) and np.allclose(sorted(got), sorted(want), rtol=.05)
def test_smallest_print_of_the_example(example): assert example["small"] == pytest.approx(.92, rel=.05)
def test_upside_down_photo_gives_the_same_sizes(example, tmp_path):
    r = measure(cv2.rotate(cv2.imread(str(ROOT / "site/example.jpg")), cv2.ROTATE_180), tmp_path); assert np.allclose(sorted(l["xMm"] for l in r["lines"]), sorted(l["xMm"] for l in example["lines"]), rtol=.04)
def test_photo_without_card_gives_no_sizes(tmp_path):
    img = cv2.imread(str(ROOT / "site/example.jpg"))[:2000]; r = measure(img, tmp_path); assert r["card"] is None and r["lines"] == []
def test_card_corners(tmp_path):
    img, t = photo(50000, "test"); r = measure(img, tmp_path); T = np.array(t["card"]); q = np.array(r["card"]["quad"]); mm = np.sqrt(cv2.contourArea(np.float32(T)) / (85.6 * 53.98))
    assert min(np.linalg.norm(q - np.roll(T, k, 0), axis=1).max() for k in range(4)) / mm < .4
def test_verdict_and_reading_distance():
    assert js('[c.verdict(1.0,1.2),c.verdict(1.18,1.2),c.verdict(1.4,1.2)]') == ["below", "close", "above"]
    a, b = js('[c.readingDistance(1.2),c.readingDistance(1.2,.5)]'); assert a == pytest.approx(34.4, abs=.1) and b == pytest.approx(a / 2, rel=.001)
def test_blurred_small_print_is_reported(): assert js('[c.blurredSmaller([{sharp:false,letters:40,share:.8,xMm:.7}],1.4),c.blurredSmaller([{sharp:true,letters:40,share:.8,xMm:.7}],1.4)]') == [True, False]
