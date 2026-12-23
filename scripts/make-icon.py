"""Generate the GYMFlow application icon (PNG + Windows ICO).

Usage: python scripts/make-icon.py
Requires Pillow. The generated files are written to build/.
"""

from pathlib import Path

from PIL import Image, ImageDraw


def generate() -> None:
    scale = 4
    size = 512 * scale
    canvas = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    def s(value: float) -> int:
        return int(round(value * scale))

    # Charcoal rounded square with a restrained border.
    draw.rounded_rectangle(
        (s(20), s(20), s(492), s(492)),
        radius=s(104),
        fill=(17, 19, 24, 255),
        outline=(43, 48, 58, 255),
        width=s(5),
    )

    lime = (163, 230, 53, 255)
    # Dumbbell: outer plates, inner plates and a central bar.
    draw.rounded_rectangle((s(82), s(154), s(122), s(358)), radius=s(16), fill=lime)
    draw.rounded_rectangle((s(390), s(154), s(430), s(358)), radius=s(16), fill=lime)
    draw.rounded_rectangle((s(131), s(197), s(170), s(315)), radius=s(12), fill=lime)
    draw.rounded_rectangle((s(342), s(197), s(381), s(315)), radius=s(12), fill=lime)
    draw.rounded_rectangle((s(168), s(239), s(344), s(273)), radius=s(16), fill=lime)

    icon = canvas.resize((512, 512), Image.Resampling.LANCZOS)
    build = Path(__file__).resolve().parent.parent / "build"
    build.mkdir(exist_ok=True)
    icon.save(build / "icon.png")
    icon.save(
        build / "icon.ico",
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )
    print(f"Wrote {build / 'icon.png'} and {build / 'icon.ico'}")


if __name__ == "__main__":
    generate()
