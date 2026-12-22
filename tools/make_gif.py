"""Join screenshots into a small looping GIF for the README.

Run: python -m tools.make_gif out.gif frame1.png frame2.png ...
"""
import sys

from PIL import Image


def main(out, frames, width=960, ms=650):
    imgs = []
    for f in frames:
        im = Image.open(f).convert("RGB")
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
        imgs.append(im.quantize(colors=128, method=Image.Quantize.MEDIANCUT))
    imgs[0].save(out, save_all=True, append_images=imgs[1:], duration=ms, loop=0, optimize=True)
    print(out)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2:])
