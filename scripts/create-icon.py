from pathlib import Path
from PIL import Image, ImageDraw

target = Path(__file__).resolve().parents[1] / "apps/desktop/assets"
target.mkdir(parents=True, exist_ok=True)

def draw_icon(stopped=False):
    image = Image.new("RGBA", (256, 256))
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((8, 8, 248, 248), radius=52, fill="#727984" if stopped else "#0067c0")
    draw.line([(60, 92), (189, 92)], fill="white", width=16)
    draw.line([(161, 64), (189, 92), (161, 120)], fill="white", width=16, joint="curve")
    draw.line([(196, 164), (67, 164)], fill="white", width=16)
    draw.line([(95, 136), (67, 164), (95, 192)], fill="white", width=16, joint="curve")
    return image

image = draw_icon()
image.save(target / "icon.ico", sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
image.resize((32,32), Image.Resampling.LANCZOS).save(target / "tray.png")
draw_icon(True).resize((32,32), Image.Resampling.LANCZOS).save(target / "tray-stopped.png")
