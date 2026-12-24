"""Makes an animation out of a film of record.mjs: cuts it, sets the pace and draws the mouse.

python3 draw.py <film without .mkv> <out.webp> <from>:<to>:<speed> ...
<from> and <to> are marks of record.mjs, with seconds added if you like: plan+0.5
"""
import bisect
import json
import re
import subprocess
import sys

from PIL import Image, ImageDraw

name, out, *parts = sys.argv[1:]
FPS, W = 12, 1200
H, K = round(W * 1320 / 2040 / 2) * 2, W / 1360
begin = float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=start_time", "-of", "csv=p=0", name + ".mkv"]))
log = [dict(e, t=e["t"] - begin) for e in json.load(open(name + ".json"))]
marks = {e["m"]: e["t"] for e in log if "m" in e}
moves = [e for e in log if "x" in e]
times = [e["t"] for e in moves]
clicks = [e["t"] for e in log if "c" in e]


def moment(s):
    mark, more = re.fullmatch(r"([a-z0-9]+?)([+-][\d.]+)?", s).groups()
    return marks[mark] + float(more or 0)


def mouse(size):
    big = size * 4
    im = Image.new("RGBA", (big, big))
    d = ImageDraw.Draw(im)
    u = big / 24
    pts = [(x * u, y * u) for x, y in [(5, 2), (5, 19), (9.4, 15.2), (12.2, 21.4), (15, 20.2), (12.3, 14.2), (18, 13.8)]]
    d.polygon(pts, fill="white")
    d.line(pts + pts[:2], fill=(15, 15, 18, 255), width=int(1.3 * u), joint="curve")
    return im.resize((size, size), Image.LANCZOS)


def ring(p):
    r = round((8 + 18 * p) * K)
    im = Image.new("RGBA", (r * 8 + 16,) * 2)
    ImageDraw.Draw(im).ellipse((4, 4, r * 8 + 10, r * 8 + 10), outline=(122, 176, 255, int(230 * (1 - p))), width=int(12 * K))
    return im.resize((r * 2 + 4,) * 2, Image.LANCZOS), r + 2


MOUSE, RAW = mouse(round(33 * K)), ["-f", "rawvideo", "-pix_fmt", "rgb24"]
enc = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", *RAW, "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-", "-c:v", "libwebp_anim", "-loop", "0", "-quality", "75", "-compression_level", "5", "-pix_fmt", "yuv420p", out], stdin=subprocess.PIPE)
total = 0
for part in parts:
    a, b, speed = part.split(":")
    a, b, speed = moment(a), moment(b), float(speed)
    dec = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-ss", str(a), "-t", str(b - a), "-i", name + ".mkv", "-vf", f"setpts=(PTS-STARTPTS)/{speed},fps={FPS},scale={W}:{H}:flags=lanczos", *RAW, "-"], stdout=subprocess.PIPE)
    i = 0
    while len(frame := dec.stdout.read(W * H * 3)) == W * H * 3:
        t = a + i / FPS * speed
        i += 1
        im = Image.frombuffer("RGB", (W, H), frame).copy()
        j = bisect.bisect(times, t) - 1
        x, y = (moves[j]["x"], moves[j]["y"]) if j >= 0 else (700, 500)
        for c in clicks:
            if 0 <= t - c < 0.45 * speed:
                r, half = ring((t - c) / (0.45 * speed))
                im.paste(r, (round(x * K) - half, round(y * K) - half), r)
        im.paste(MOUSE, (round((x - 6) * K), round((y - 2.5) * K)), MOUSE)
        enc.stdin.write(im.tobytes())
        total += 1
enc.stdin.close()
sys.exit(enc.wait() or print(f"{out}: {total / FPS:.0f} seconds"))
