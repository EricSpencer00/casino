import sys, glob
from PIL import Image
asset, rnd = sys.argv[1], sys.argv[2]
fs = sorted(glob.glob(f"art/raw/{asset}/{rnd}-*.webp"))
ims = [Image.open(f).convert("RGB") for f in fs]
h = 420
ims = [im.resize((int(im.width*h/im.height), h)) for im in ims]
W = sum(i.width for i in ims) + 10*(len(ims)+1)
sheet = Image.new("RGB", (W, h+20), (200,200,200))
x = 10
for im in ims:
    sheet.paste(im, (x, 10)); x += im.width + 10
sheet.save(f"/private/tmp/claude-501/-Users-eric/5ea721a4-680a-4ad3-8761-4850d4cb1f28/scratchpad/{asset}-{rnd}.png")
