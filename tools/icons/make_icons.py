"""Makes every logo and icon size from the one official logo image.

    python tools/icons/make_icons.py      (needs Pillow: pip install pillow)

Source: apps/web/public/images/logo.jpg (2000×2000, globe with orbiting satellite on navy).
Writes into apps/web/public/:
    images/logo-mark.png        tight crop, navy background made transparent (top bar, footer…)
    icons/icon-192.png, -512    square app icons (installable app / PWA)
    icons/maskable-512.png      full logo with padding, safe for Android's round/squircle masks
    icons/apple-touch-icon.png  iPhone home screen (180×180)
    icons/favicon-48.png        browser tab
"""

from pathlib import Path

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "apps" / "web" / "public"
SOURCE = PUBLIC / "images" / "logo.jpg"


def main() -> None:
    logo = Image.open(SOURCE).convert("RGB")
    background = logo.getpixel((10, 10))  # the navy of the logo's background

    # Where the drawing is: every pixel clearly different from the background.
    difference = ImageChops.difference(logo, Image.new("RGB", logo.size, background)).convert("L")
    left, top, right, bottom = difference.point(lambda v: 255 if v > 40 else 0).getbbox()
    # A square around it, with a little breathing room.
    size = int(max(right - left, bottom - top) * 1.08)
    cx, cy = (left + right) // 2, (top + bottom) // 2
    box = (cx - size // 2, cy - size // 2, cx + size // 2, cy + size // 2)
    tight = logo.crop(box)

    # Transparent background: pixels close to the navy fade out smoothly (soft edges).
    tight_diff = ImageChops.difference(tight, Image.new("RGB", tight.size, background)).convert("L")
    alpha = tight_diff.point(lambda v: 0 if v < 12 else min(255, (v - 12) * 6))
    mark = tight.convert("RGBA")
    mark.putalpha(alpha)

    resample = Image.Resampling.LANCZOS
    outputs = {
        PUBLIC / "images" / "logo-mark.png": mark.resize((256, 256), resample),
        PUBLIC / "icons" / "icon-192.png": tight.resize((192, 192), resample),
        PUBLIC / "icons" / "icon-512.png": tight.resize((512, 512), resample),
        # The original already has wide margins: it fits Android's "safe zone" as it is.
        PUBLIC / "icons" / "maskable-512.png": logo.resize((512, 512), resample),
        PUBLIC / "icons" / "apple-touch-icon.png": tight.resize((180, 180), resample),
        PUBLIC / "icons" / "favicon-48.png": tight.resize((48, 48), resample),
    }
    for path, image in outputs.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        image.save(path, optimize=True)
        print(f"{path.relative_to(ROOT)}  {image.size[0]}x{image.size[1]}  {path.stat().st_size // 1024} kB")


if __name__ == "__main__":
    main()
