# Small Print

Is the text on that label too small to read? Photograph it next to a bank card and get the letter size in millimetres.

![A biscuit label with a card next to it; the ingredients measure 0.90 mm, below the 1.2 mm EU minimum](docs/screenshot.jpg)

Medicine leaflets, food labels and contracts are often printed too small, and nobody can prove it without a ruler and a magnifier. EU food law asks for a small "x" of at least 1.2 mm for mandatory information (0.9 mm on small packs). This page measures it, and tells you how close you have to hold the text to read it easily.

Everything runs in the browser. The photo never leaves the device, there is no server, no API key and no library: [`site/core.js`](site/core.js) is plain JavaScript.

## Run it

```
python -m http.server 8000 --directory site
```

Open http://localhost:8000 and press "Try the example".

## How it works

1. **Find the card.** Every bank card is 85.60 x 53.98 mm. The code looks for four straight edges whose shape fits such a card seen by a phone camera, and checks that the corners are round, because paper has sharp ones.
2. **Flatten the photo.** The four corners give the exact tilt of the table, so the photo is redrawn as if taken from straight above, in millimetres.
3. **Measure the letters.** Ink is separated from paper, letters are joined into lines, and each line is read from both sides, so an upside-down photo works too. The size reported is the height of a small "x".
4. **Say what it means.** The size is compared with the legal minimum, and turned into a reading distance: people read at full speed when the "x" covers at least 0.2 degrees of view ([Legge and Bigelow, 2011](https://pmc.ncbi.nlm.nih.gov/articles/PMC3428264)).

When a photo is too blurred to measure some of the print, the page says so and asks for a closer photo.

## How accurate is it

Final run on 40 computer-made 12-megapixel photos with random labels, cards, tilt, light, shadow, blur and noise. The fonts were never used for tuning, and the code was frozen before this run.

| | Result |
|---|---|
| Lines of text found, once the card is found | 556 of 557 |
| Typical error, sharp lines | 1.5% |
| 90% of sharp lines within | 5.1% |
| Smallest print within 10% of the truth | 35 of 35 photos |
| Card found without help | 35 of 40 photos, never a wrong object |
| Card wrongly reported in real phone photos without a card | 0 of 70 |

If the card is not found, you drag four corners onto it. This happens mostly when the card has the same colour as what it lies on.

**What is not tested yet:** photos taken by hand of real packs measured with a ruler. The accuracy above is for flat, computer-made photos, so expect it to be lower on glossy, curved or crumpled packs.

## Limits

- Card and text must lie at the same height. Text 1 cm closer to the camera than the card reads about 4% too big.
- On bottles and tubes only the part that faces the camera is right.
- Capitals and numbers have no small "x". Their size is converted with a fixed ratio (0.72), so they are less exact: 90% within 9%.
- The distance for weaker eyesight is a proportional estimate, not a medical result.
- The law covers mandatory food information in the EU only. This is a measurement, not legal advice.

## Repeat the numbers

```
pip install -r requirements.txt
python eval/run.py test 50000 40     # needs Node and the Windows fonts, about 1 minute
python -m pytest
```

The full output of the final run is in [`reports/final.txt`](reports/final.txt).
