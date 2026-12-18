#!/usr/bin/env python3
"""
Procedural synthwave background video for Indoor Cycling Studio demo.
Seamless 32s loop @ 30fps, 1280x720, 90 BPM beat pulse.
Pipes raw RGB frames to ffmpeg (H.264, heavy compression).
"""
import numpy as np
import subprocess, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter

W, H = 1280, 720
FPS = 30
LOOP = 32.0                      # seconds, seamless
N_FRAMES = int(LOOP * FPS)       # 960
BPM = 90.0
BEATS = BPM / 60.0               # 1.5 beats/s -> 48 beats per loop (integer!)
HORIZON = 420
CX = W // 2

# ---------- precomputed static layers ----------
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)

# sky gradient: dark indigo top -> purple at horizon
sky_t = np.clip(yy / HORIZON, 0, 1)[..., None]
SKY_TOP = np.array([10, 7, 30], np.float32)
SKY_HOR = np.array([52, 16, 82], np.float32)
sky = SKY_TOP + (SKY_HOR - SKY_TOP) * sky_t**1.2

# stars (static positions, integer-cycle twinkle -> seamless)
rng = np.random.default_rng(42)
N_STARS = 190
sx = rng.integers(0, W, N_STARS)
sy = rng.integers(10, HORIZON - 40, N_STARS)
s_phase = rng.uniform(0, 2 * np.pi, N_STARS)
s_k = rng.integers(1, 4, N_STARS)              # integer cycles per loop
s_bright = rng.uniform(0.35, 1.0, N_STARS)
star_color = np.array([200, 225, 255], np.float32)

# sun geometry
SUN_X, SUN_Y, SUN_R = CX, 292, 136
d_sun = np.sqrt((xx - SUN_X) ** 2 + (yy - SUN_Y) ** 2).astype(np.float32)
sun_top_col = np.array([255, 226, 84], np.float32)    # yellow
sun_bot_col = np.array([255, 41, 117], np.float32)    # hot pink
sun_v = np.clip((yy - (SUN_Y - SUN_R)) / (2 * SUN_R), 0, 1)[..., None]
sun_col = sun_top_col + (sun_bot_col - sun_top_col) * sun_v
sun_mask = (d_sun <= SUN_R).astype(np.float32)
# retro stripes: gaps widen toward the bottom of the sun (only below sun center)
stripe_zone = np.clip(yy - (SUN_Y + 6), 0, None)
band = np.mod(stripe_zone, 30.0)
cut_w = 3.0 + stripe_zone / SUN_R * 11.0
striped_ok = np.where(stripe_zone > 0, band >= cut_w, True).astype(np.float32)
sun_striped = sun_mask * striped_ok
sun_a = (sun_striped * np.clip(SUN_R - d_sun, 0, 1.5) / 1.5)[..., None]  # 1.5px edge smoothing

# mountains (two static ridge silhouettes)
def ridge(seed, base, amp, freqs):
    r = np.random.default_rng(seed)
    h = np.zeros(W, np.float32)
    for f in freqs:
        h += r.uniform(0.3, 1.0) * np.sin(2 * np.pi * (np.arange(W) / W) * f + r.uniform(0, 6.28))
    return base + amp * h / max(len(freqs), 1) ** 0.5
ridge_far = ridge(7, 34, 26, [3, 5, 9, 17])
ridge_near = ridge(13, 18, 20, [4, 7, 13])

# vignette
vr = np.sqrt(((xx - CX) / 760.0) ** 2 + ((yy - 360) / 430.0) ** 2)
vignette = np.clip(1.06 - 0.5 * vr ** 2, 0.5, 1.0)[..., None].astype(np.float32)

# grid constants
A = 900.0            # Z = A / D
S_GRID = 2.3         # vertical line scale
GRID_COL = np.array([255, 44, 152], np.float32)
MAG = np.array([255, 60, 170], np.float32)

D = np.clip(yy - HORIZON, 1.0, None)                     # rows below horizon
ground_mask = (yy >= HORIZON)
Zg = np.where(ground_mask, A / D, 0.0)

# ---------- text ----------
WORDS = ["EVERYBODY", "FASTER", "HARDER", "TOGETHER"]
FONT_PATH = "/System/Library/Fonts/Supplemental/Arial Black.ttf"
font = ImageFont.truetype(FONT_PATH, 96)
TEXT_Y = 118
word_imgs = []
for w in WORDS:
    tmp = Image.new("RGBA", (W, 260), (0, 0, 0, 0))
    d = ImageDraw.Draw(tmp)
    bbox = d.textbbox((0, 0), w, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    d.text(((W - tw) / 2 - bbox[0], (260 - th) / 2 - bbox[1]), w, font=font, fill=(255, 250, 253, 255))
    word_imgs.append(tmp)

GLOW_COL = np.array([255, 55, 165], np.float32)

def smoothstep(e0, e1, x):
    t = np.clip((x - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)

# ---------- frame renderer ----------
def render_frame(t):
    # beat pulse (integer beats per loop -> seamless)
    phase = (t * BEATS) % 1.0
    pulse = np.exp(-phase * 7.5)

    frame = sky.copy()

    # stars twinkle
    tw = s_bright * (0.55 + 0.45 * np.sin(2 * np.pi * (s_k * t / LOOP) + s_phase))
    frame[sy, sx] += (star_color * tw[:, None]).astype(np.uint8)

    # ambient glow around the sun in the sky
    sky_glow = np.exp(-d_sun / 300.0)[..., None] * MAG * (0.16 + 0.10 * pulse)
    frame += sky_glow

    # sun halo (pulses on beat)
    halo = np.exp(-np.maximum(0, d_sun - SUN_R) / 55.0)[..., None]
    frame += halo * sun_col * (0.85 + 0.55 * pulse)

    # sun disc with stripes (alpha composite, soft edge)
    frame = frame * (1 - sun_a) + sun_col * sun_a

    # mountains
    for rg, col in ((ridge_far, np.array([26, 12, 48], np.float32)),
                    (ridge_near, np.array([13, 6, 28], np.float32))):
        top = (HORIZON - rg)[None, :]
        m = (yy >= top) & (yy < HORIZON)
        grad = np.clip((yy - top) / 40.0, 0, 1)[..., None]
        frame[m] = frame[m] * (1 - grad[m]) + col * grad[m]

    # ground base
    g_t = np.clip((yy - HORIZON) / (H - HORIZON), 0, 1)[..., None]
    G_TOP = np.array([30, 10, 46], np.float32)
    G_BOT = np.array([8, 3, 16], np.float32)
    ground = G_TOP + (G_BOT - G_TOP) * g_t
    frame = np.where(ground_mask[..., None], ground, frame)

    # perspective grid
    scroll = 48.0 * (t / LOOP)                     # 48 cells per loop -> seamless
    zl = Zg + scroll
    frac_h = np.mod(zl, 1.0)
    dist_h = np.minimum(frac_h, 1.0 - frac_h)
    fade_z = np.clip(1.0 - (Zg - 26.0) / 20.0, 0, 1)      # fade dense lines near horizon
    line_h = np.exp(-(dist_h / 0.05) ** 2) * fade_z

    U = np.where(ground_mask, (xx - CX) * S_GRID / D, 0.0)
    frac_v = np.mod(U, 1.0)
    dist_v = np.minimum(frac_v, 1.0 - frac_v)
    line_v = np.exp(-(dist_v / 0.055) ** 2) * fade_z

    grid_i = np.maximum(line_h, line_v * 0.85)
    frame += (grid_i[..., None] * GRID_COL * (0.5 + 0.55 * pulse) * ground_mask[..., None])

    # light shaft under the sun on the ground
    shaft = np.exp(-((xx - CX) / 170.0) ** 2) * np.exp(-D / 95.0) * ground_mask
    frame += (shaft[..., None] * MAG * (0.28 + 0.2 * pulse))

    # horizon haze line
    haze = np.exp(-np.abs(yy - HORIZON) / 5.5)[..., None] * MAG * (0.5 + 0.25 * pulse)
    frame += haze

    # text (8s per word -> 4 words in 32s loop)
    wi = int(t // 8) % 4
    tl = t - wi * 8.0
    alpha = float(smoothstep(0.0, 0.6, tl) * smoothstep(0.0, 0.6, 8.0 - tl))
    if alpha > 0.01:
        scale = 1.0 + 0.045 * pulse
        img = word_imgs[wi]
        nw, nh = int(W * scale), int(260 * scale)
        img_r = img.resize((nw, nh), Image.LANCZOS)
        a = np.asarray(img_r, np.float32)[..., 3:4] / 255.0
        glow = img_r.filter(ImageFilter.GaussianBlur(9))
        g = np.asarray(glow, np.float32)[..., 3:4] / 255.0
        px0, py0 = (W - nw) // 2, TEXT_Y - 130
        y0, y1 = max(0, py0), min(H, py0 + nh)
        x0, x1 = max(0, px0), min(W, px0 + nw)
        aa = a[y0 - py0:y1 - py0, x0 - px0:x1 - px0]
        gg = g[y0 - py0:y1 - py0, x0 - px0:x1 - px0]
        region = frame[y0:y1, x0:x1]
        region += gg * GLOW_COL * (0.9 + 0.5 * pulse) * alpha
        region = region * (1 - aa * alpha * 0.9) + np.array([255, 250, 253], np.float32) * aa * alpha
        frame[y0:y1, x0:x1] = region

    # vignette + dither + clamp
    frame *= vignette
    frame += (rng.random((H, W, 1), dtype=np.float32) - 0.5) * 2.2
    np.clip(frame, 0, 255, out=frame)
    return frame.astype(np.uint8)

# ---------- main: pipe to ffmpeg ----------
out_path = sys.argv[1] if len(sys.argv) > 1 else "/tmp/demo_loop.mp4"
crf = sys.argv[2] if len(sys.argv) > 2 else "38"
cmd = [
    "ffmpeg", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24",
    "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
    "-c:v", "libx264", "-preset", "slow", "-crf", crf,
    "-pix_fmt", "yuv420p", "-g", "96", "-movflags", "+faststart",
    out_path,
]
proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
for i in range(N_FRAMES):
    frame = render_frame(i / FPS)
    proc.stdin.write(frame.tobytes())
    if i % 120 == 0:
        print(f"frame {i}/{N_FRAMES}", flush=True)
proc.stdin.close()
rc = proc.wait()
err = proc.stderr.read().decode()[-500:]
print("ffmpeg rc:", rc)
if rc != 0:
    print(err)
    sys.exit(1)
print("done:", out_path)