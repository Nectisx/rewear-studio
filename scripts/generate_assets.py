"""
Génère les ressources statiques de REWEAR STUDIO :
- textures de fond (tapis blanc et noir, parquet clair, béton, pierre claire, drap blanc) : procédurales, sans IA ;
- photos de l'article de démonstration (short fictif « Atelier Nord ») et leurs masques exacts.

Usage : python3 scripts/generate_assets.py
Les fichiers sont écrits dans public/backgrounds et public/demo.
"""

from __future__ import annotations

import math
import os
import random

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BG_DIR = os.path.join(ROOT, "public", "backgrounds")
DEMO_DIR = os.path.join(ROOT, "public", "demo")
os.makedirs(BG_DIR, exist_ok=True)
os.makedirs(DEMO_DIR, exist_ok=True)

rng = np.random.default_rng(42)
random.seed(42)


def value_noise(w: int, h: int, cells_x: int, cells_y: int | None = None) -> np.ndarray:
    """Bruit de valeur lissé (0..1) obtenu par agrandissement bicubique d'une grille aléatoire."""
    cells_y = cells_y or max(1, round(cells_x * h / w))
    small = (rng.random((cells_y + 1, cells_x + 1)) * 255).astype(np.uint8)
    img = Image.fromarray(small, "L").resize((w, h), Image.BICUBIC)
    return np.asarray(img, dtype=np.float32) / 255.0


def fbm(w: int, h: int, base_cells: int, octaves: int = 4, gain: float = 0.5) -> np.ndarray:
    total = np.zeros((h, w), dtype=np.float32)
    amp, norm, cells = 1.0, 0.0, base_cells
    for _ in range(octaves):
        total += value_noise(w, h, cells) * amp
        norm += amp
        amp *= gain
        cells *= 2
    return total / norm


def save_jpeg(arr: np.ndarray, path: str, quality: int = 86) -> None:
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").save(path, "JPEG", quality=quality, optimize=True, progressive=True)


# ---------------------------------------------------------------------------
# Parquet clair
# ---------------------------------------------------------------------------

def make_parquet(size: int = 2048) -> np.ndarray:
    w = h = size
    out = np.zeros((h, w, 3), dtype=np.float32)
    plank_w = size // 5
    palette = [
        (222, 200, 168),
        (214, 190, 156),
        (228, 208, 178),
        (208, 184, 150),
        (219, 196, 162),
    ]
    xs = np.arange(w)
    for col in range(math.ceil(w / plank_w) + 1):
        x0 = col * plank_w
        x1 = min(w, x0 + plank_w)
        if x0 >= w:
            break
        # joints décalés sur chaque colonne
        y = -int(rng.integers(200, 1400))
        while y < h:
            length = int(rng.integers(1300, 2300))
            y0, y1 = max(0, y), min(h, y + length)
            if y1 > y0:
                pw, ph = x1 - x0, y1 - y0
                base = np.array(palette[int(rng.integers(0, len(palette)))], dtype=np.float32)
                base *= 1.0 + (rng.random() - 0.5) * 0.06
                # veinage : lignes longues presque droites, légère ondulation basse fréquence
                warp = (fbm(pw, ph, 2, 2) - 0.5) * 1.6 + (value_noise(pw, ph, 2, 3) - 0.5) * 0.8
                xx = np.tile(np.arange(pw, dtype=np.float32), (ph, 1))
                period = rng.uniform(18, 34)
                phase = rng.random()
                rings = np.sin(2 * math.pi * (xx / period + warp + phase))
                rings = ((rings + 1) / 2) ** 3
                streaks = value_noise(pw, ph, max(4, pw // 2), max(2, ph // 260))
                streaks2 = value_noise(pw, ph, max(4, pw // 6), max(2, ph // 400))
                tone = 1.0 - rings * 0.055 - (streaks - 0.5) * 0.07 - (streaks2 - 0.5) * 0.06
                tone *= 1.0 - (fbm(pw, ph, 2, 2) - 0.5) * 0.06
                plank = base[None, None, :] * tone[:, :, None]
                # léger chanfrein
                bevel = np.ones((ph, pw), dtype=np.float32)
                bevel[:, :3] *= 0.86
                bevel[:, -2:] *= 0.9
                if y >= 0:
                    bevel[:3, :] *= 0.84
                plank *= bevel[:, :, None]
                out[y0:y1, x0:x1] = plank
            y += length
    # joints entre colonnes
    for col in range(1, math.ceil(w / plank_w)):
        x = col * plank_w
        out[:, max(0, x - 1):x + 1] *= 0.62
    # éclairage très doux
    light = 1.0 + (fbm(w, h, 2, 2) - 0.5) * 0.05
    out *= light[:, :, None]
    return out


# ---------------------------------------------------------------------------
# Tapis blanc (bouclette / poils courts)
# ---------------------------------------------------------------------------

def make_rug(size: int = 2048, base_rgb=(244, 241, 235), lambert_gain=0.22, fiber_gain=0.12) -> np.ndarray:
    """Tapis bouclette blanc : champ de hauteur bosselé éclairé (Lambert) + fibres fines."""
    w = h = size
    hfield = value_noise(w, h, size // 9) ** 1.6 * 1.0 + value_noise(w, h, size // 5) ** 2 * 0.45 + fbm(w, h, 24, 2) * 0.35
    hfield = np.asarray(Image.fromarray((hfield / hfield.max() * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)), dtype=np.float32) / 255.0
    gy, gx = np.gradient(hfield * 7.0)
    nz = 1.0 / np.sqrt(gx ** 2 + gy ** 2 + 1)
    nx, ny = -gx * nz, -gy * nz
    lx, ly, lz = -0.45, -0.55, 0.7
    lnorm = math.sqrt(lx * lx + ly * ly + lz * lz)
    lambert = np.clip((nx * lx + ny * ly + nz * lz) / lnorm, 0, 1)
    cavity = 0.85 + 0.15 * (hfield / hfield.max())
    layer = Image.new("L", (w, h), 128)
    draw = ImageDraw.Draw(layer)
    for _ in range(120_000):
        x = random.random() * w
        y = random.random() * h
        ang = random.random() * math.pi * 2
        length = random.uniform(4, 11)
        v = int(random.gauss(128, 30))
        draw.line((x, y, x + math.cos(ang) * length, y + math.sin(ang) * length), fill=max(40, min(220, v)), width=1)
    fibers = (np.asarray(layer.filter(ImageFilter.GaussianBlur(0.6)), dtype=np.float32) / 255.0 - 0.5)
    soft = fbm(w, h, 3, 3)
    tone = (1.05 - lambert_gain + lambert * lambert_gain) * cavity + fibers * fiber_gain + (soft - 0.5) * 0.04
    base = np.array(base_rgb, dtype=np.float32)
    return base[None, None, :] * tone[:, :, None]


def make_black_rug(size: int = 2048) -> np.ndarray:
    """Tapis noir à poils courts : même méthode que le tapis blanc, relief plus marqué."""
    out = make_rug(size, base_rgb=(46, 45, 47), lambert_gain=0.55, fiber_gain=0.35)
    return np.clip(out, 0, 255)


def make_concrete(size: int = 2048) -> np.ndarray:
    """Béton ciré gris clair : nuances basse fréquence, grain fin, petits pores."""
    w = h = size
    clouds = fbm(w, h, 3, 5, 0.55)
    mottling = fbm(w, h, 24, 3, 0.5)
    grain = rng.normal(0, 1, (h, w)).astype(np.float32)
    grain = np.asarray(Image.fromarray(np.clip(grain * 40 + 128, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7)), dtype=np.float32) / 255.0 - 0.5
    tone = 0.93 + (clouds - 0.5) * 0.12 + (mottling - 0.5) * 0.05 + grain * 0.05
    pores = Image.new("L", (w, h), 0)
    pd = ImageDraw.Draw(pores)
    for _ in range(9000):
        x, y = random.random() * w, random.random() * h
        r = random.choice((0.8, 1.0, 1.3, 1.8))
        pd.ellipse((x - r, y - r, x + r, y + r), fill=random.randint(60, 160))
    pores_np = np.asarray(pores.filter(ImageFilter.GaussianBlur(0.6)), dtype=np.float32) / 255.0
    tone = tone - pores_np * 0.18
    base = np.array([182, 182, 179], dtype=np.float32)
    return base[None, None, :] * tone[:, :, None]


# ---------------------------------------------------------------------------
# Pierre claire et drap blanc (ajoutés après coup : générateur à part, pour ne pas
# changer les textures et les photos de démonstration déjà produites)
# ---------------------------------------------------------------------------

def make_stone(size: int = 2048) -> np.ndarray:
    """Pierre calcaire claire (type travertin) : nuances douces, veines fines horizontales, petits trous."""
    w = h = size
    clouds = fbm(w, h, 3, 5, 0.55)
    mottling = fbm(w, h, 18, 3, 0.5)
    # veines : quelques lignes fines et irrégulières, d'intensité variable sur leur longueur
    yy = np.tile(np.arange(h, dtype=np.float32)[:, None], (1, w))
    veins = np.zeros((h, w), dtype=np.float32)
    for _ in range(5):
        y0 = rng.uniform(0, h)
        warp = (fbm(w, h, 3, 3) - 0.5) * rng.uniform(80, 200)
        width = rng.uniform(1.5, 4.0)
        strength = np.clip((fbm(w, h, 4, 2) - 0.35) * 2.2, 0, 1)
        veins += np.exp(-((yy - y0 - warp) / width) ** 2) * strength * rng.uniform(0.5, 1.0)
    grain = rng.normal(0, 1, (h, w)).astype(np.float32)
    grain = np.asarray(Image.fromarray(np.clip(grain * 40 + 128, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) / 255.0 - 0.5
    tone = 0.95 + (clouds - 0.5) * 0.10 + (mottling - 0.5) * 0.05 + grain * 0.035 - np.clip(veins, 0, 1) * 0.06
    holes = Image.new("L", (w, h), 0)
    hd = ImageDraw.Draw(holes)
    for _ in range(2600):
        x, y = random.random() * w, random.random() * h
        rx = random.choice((1.0, 1.5, 2.2, 3.0))
        hd.ellipse((x - rx * 2.2, y - rx, x + rx * 2.2, y + rx), fill=random.randint(50, 140))
    holes_np = np.asarray(holes.filter(ImageFilter.GaussianBlur(0.8)), dtype=np.float32) / 255.0
    tone = tone - holes_np * 0.12
    base = np.array([226, 219, 206], dtype=np.float32)
    # légère variation de teinte (zones plus chaudes)
    warm = (fbm(w, h, 2, 2) - 0.5)[:, :, None] * np.array([6, 2, -6], dtype=np.float32)[None, None, :]
    return base[None, None, :] * tone[:, :, None] + warm


def make_sheet(size: int = 2048) -> np.ndarray:
    """Drap de coton blanc bien tendu : quelques plis très doux, éclairés, et trame fine du tissu."""
    w = h = size
    # plis : relief basse fréquence étiré en diagonale
    hfield = np.zeros((h, w), dtype=np.float32)
    xx, yy = np.meshgrid(np.arange(w, dtype=np.float32), np.arange(h, dtype=np.float32))
    for _ in range(5):
        ang = rng.uniform(-0.6, 0.6) + math.pi / 4
        u = xx * math.cos(ang) + yy * math.sin(ang)
        center = rng.uniform(0, size * 1.4)
        width = rng.uniform(70, 180)
        amp = rng.uniform(0.5, 1.0)
        along = fbm(w, h, 2, 2)
        hfield += amp * np.exp(-((u - center) / width) ** 2) * (0.4 + along)
    hfield += (fbm(w, h, 3, 3) - 0.5) * 0.6
    gy, gx = np.gradient(hfield * 90.0)
    nz = 1.0 / np.sqrt(gx ** 2 + gy ** 2 + 1)
    nx, ny = -gx * nz, -gy * nz
    lx, ly, lz = -0.4, -0.5, 0.77
    lnorm = math.sqrt(lx * lx + ly * ly + lz * lz)
    lambert = np.clip((nx * lx + ny * ly + nz * lz) / lnorm, 0, 1)
    # trame toile : fils horizontaux et verticaux très fins
    weave = (np.sin(xx * math.pi / 2.0) * np.sin(yy * math.pi / 2.0)) * 0.5
    weave = np.asarray(Image.fromarray(np.clip(weave * 60 + 128, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.5)), dtype=np.float32) / 255.0 - 0.5
    slub = fbm(w, h, 40, 3) - 0.5
    tone = 0.84 + lambert * 0.17 + weave * 0.03 + slub * 0.02 + (fbm(w, h, 2, 2) - 0.5) * 0.04
    base = np.array([246, 245, 242], dtype=np.float32)
    return base[None, None, :] * tone[:, :, None]


def save_added_backgrounds() -> None:
    global rng
    saved_rng, saved_random = rng, random.getstate()
    rng = np.random.default_rng(2026)
    random.seed(2026)
    try:
        print("pierre…")
        save_jpeg(make_stone(), os.path.join(BG_DIR, "pierre-claire.jpg"), 84)
        print("drap…")
        save_jpeg(make_sheet(), os.path.join(BG_DIR, "drap-blanc.jpg"), 84)
    finally:
        rng = saved_rng
        random.setstate(saved_random)


# ---------------------------------------------------------------------------
# Photos de démonstration : short fictif « Atelier Nord »
# ---------------------------------------------------------------------------

def sheet_background(w: int, h: int) -> np.ndarray:
    """Drap gris chaud légèrement froissé, éclairage inégal (dominante jaune volontaire)."""
    wrinkles = fbm(w, h, 3, 5, 0.55)
    ridges = np.abs(fbm(w, h, 6, 3) - 0.5) * 2
    tone = 0.9 + (wrinkles - 0.5) * 0.16 - (1 - ridges) ** 8 * 0.05
    yy = np.linspace(0, 1, h, dtype=np.float32)[:, None]
    xx = np.linspace(0, 1, w, dtype=np.float32)[None, :]
    light = 1.03 - 0.16 * ((xx - 0.35) ** 2 + (yy - 0.25) ** 2)
    base = np.array([204, 193, 172], dtype=np.float32)
    return base[None, None, :] * (tone * light)[:, :, None]


def twill(w: int, h: int, scale: float = 1.0) -> np.ndarray:
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    lines = (np.sin((xx + yy) * 0.9 / scale) + 1) / 2
    noise = value_noise(w, h, max(4, w // 4))
    return 1.0 - lines * 0.05 - (noise - 0.5) * 0.08


def shorts_polygon(cx: float, top: float, width: float, height: float):
    half = width / 2
    wb = height * 0.11  # ceinture
    return [
        (cx - half * 0.93, top),
        (cx + half * 0.93, top),
        (cx + half * 0.95, top + wb),
        (cx + half * 1.06, top + height * 0.62),
        (cx + half * 1.1, top + height),
        (cx + half * 0.08, top + height * 0.97),
        (cx + half * 0.0, top + height * 0.56),
        (cx - half * 0.08, top + height * 0.97),
        (cx - half * 1.1, top + height),
        (cx - half * 1.06, top + height * 0.62),
        (cx - half * 0.95, top + wb),
    ]


def draw_garment(w: int, h: int, view: str, seed: int):
    random.seed(seed)
    bg = sheet_background(w, h)
    mask = Image.new("L", (w, h), 0)
    md = ImageDraw.Draw(mask)
    cx, top = w * 0.5, h * 0.16
    gw, gh = w * 0.64, h * 0.62
    poly = shorts_polygon(cx, top, gw, gh)
    md.polygon(poly, fill=255)

    # cordons (face uniquement) : structures fines qui doivent survivre au détourage
    cord_layer = Image.new("L", (w, h), 0)
    cd = ImageDraw.Draw(cord_layer)
    if view == "face":
        for side in (-1, 1):
            pts = []
            x0, y0 = cx + side * w * 0.025, top + gh * 0.07
            for i in range(40):
                t = i / 39
                pts.append((x0 + side * (math.sin(t * 2.2) * w * 0.05 + t * w * 0.035), y0 + t * h * 0.2))
            cd.line(pts, fill=255, width=max(5, int(w * 0.007)), joint="curve")
            ex, ey = pts[-1]
            r = w * 0.008
            cd.rounded_rectangle((ex - r, ey - r * 0.5, ex + r, ey + r * 3.2), radius=r * 0.6, fill=255)
    mask_np = np.maximum(np.asarray(mask), np.asarray(cord_layer))
    mask_full = Image.fromarray(mask_np, "L")

    # tissu bleu marine
    navy = np.array([34, 44, 72], dtype=np.float32)
    fabric = twill(w, h)
    shade = fbm(w, h, 3, 3)
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    lightg = 1.05 - 0.25 * (((xx / w) - 0.4) ** 2 + ((yy / h) - 0.3) ** 2)
    garment = navy[None, None, :] * (fabric * (0.92 + (shade - 0.5) * 0.25) * lightg)[:, :, None]

    img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8), "RGB")
    gimg = Image.fromarray(np.clip(garment, 0, 255).astype(np.uint8), "RGB")

    # ombre réelle du vêtement sur le drap
    shadow = mask.filter(ImageFilter.GaussianBlur(w * 0.012))
    sh = np.asarray(shadow, dtype=np.float32) / 255.0
    sh = np.roll(np.roll(sh, int(w * 0.006), axis=1), int(h * 0.008), axis=0)
    base_np = np.asarray(img, dtype=np.float32) * (1 - sh[:, :, None] * 0.35)
    img = Image.fromarray(np.clip(base_np, 0, 255).astype(np.uint8), "RGB")
    img.paste(gimg, (0, 0), mask)

    d = ImageDraw.Draw(img)
    stitch = (96, 108, 140)
    # ceinture élastique : fronces
    wb = gh * 0.11
    for i in range(70):
        x = poly[0][0] + (poly[1][0] - poly[0][0]) * (i / 69)
        d.line((x, top + 6, x + 3, top + wb - 6), fill=(28, 36, 60), width=2)
    d.line((poly[0][0] + 8, top + wb, poly[1][0] - 8, top + wb), fill=stitch, width=3)
    # coutures latérales et ourlets en pointillés
    for (ax, ay), (bx, by) in ((poly[3], poly[4]), (poly[9], poly[8])):
        steps = 60
        for i in range(0, steps, 2):
            t0, t1 = i / steps, (i + 1) / steps
            d.line((ax + (bx - ax) * t0, ay + (by - ay) * t0, ax + (bx - ax) * t1, ay + (by - ay) * t1), fill=stitch, width=3)
    for (ax, ay), (bx, by) in ((poly[4], poly[5]), (poly[7], poly[8])):
        oy = -h * 0.022
        steps = 50
        for i in range(0, steps, 2):
            t0, t1 = i / steps, (i + 1) / steps
            d.line((ax + (bx - ax) * t0, ay + (by - ay) * t0 + oy, ax + (bx - ax) * t1, ay + (by - ay) * t1 + oy), fill=stitch, width=3)

    if view == "face":
        # poches italiennes
        half = gw / 2
        def side_x(yv, sgn):
            t = (yv - (top + wb)) / (gh * 0.62 - wb)
            return cx + sgn * half * (0.95 + (1.06 - 0.95) * t)
        for side in (-1, 1):
            p0 = (cx + side * half * 0.6, top + wb)
            p2y = top + gh * 0.36
            p2 = (side_x(p2y, side) - side * 4, p2y)
            p1 = (cx + side * half * 0.64, top + gh * 0.31)
            pts = []
            for i in range(31):
                t = i / 30
                pts.append(((1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * p1[0] + t * t * p2[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * p1[1] + t * t * p2[1]))
            d.line(pts, fill=stitch, width=4, joint="curve")
        # logo brodé générique (monogramme fictif)
        lx, ly = cx - gw * 0.33, top + gh * 0.72
        d.ellipse((lx - 26, ly - 26, lx + 26, ly + 26), outline=(236, 236, 232), width=5)
        d.line((lx - 12, ly + 12, lx, ly - 14, lx + 12, ly + 12), fill=(236, 236, 232), width=5)
        d.line((lx - 6, ly + 2, lx + 6, ly + 2), fill=(236, 236, 232), width=4)
        # cordons blancs
        cords = Image.new("RGB", (w, h), (238, 236, 230))
        ctex = np.asarray(cords, dtype=np.float32) * (0.9 + value_noise(w, h, w // 6)[:, :, None] * 0.12)
        img.paste(Image.fromarray(np.clip(ctex, 0, 255).astype(np.uint8)), (0, 0), cord_layer)
        # œillets
        for side in (-1, 1):
            ex, ey = cx + side * w * 0.025, top + gh * 0.07
            d.ellipse((ex - 9, ey - 9, ex + 9, ey + 9), outline=(170, 170, 176), width=3)
        # défaut réel : petite tache claire sur la jambe gauche (doit rester visible après retouche)
        tx, ty = cx - gw * 0.2, top + gh * 0.86
        stain = Image.new("L", (w, h), 0)
        ImageDraw.Draw(stain).ellipse((tx - 24, ty - 15, tx + 22, ty + 17), fill=120)
        stain = stain.filter(ImageFilter.GaussianBlur(7))
        img.paste(Image.new("RGB", (w, h), (120, 128, 146)), (0, 0), stain)
    else:
        # dos : poche plaquée et étiquette de marque cousue
        px, py = cx + gw * 0.22, top + gh * 0.26
        d.rounded_rectangle((px - gw * 0.11, py, px + gw * 0.11, py + gh * 0.2), radius=12, outline=stitch, width=4)
        d.rectangle((cx - 34, top + 10, cx + 34, top + 38), fill=(236, 233, 226))
        d.line((cx - 34, top + 10, cx + 34, top + 10), fill=(200, 196, 188), width=2)

    # légère rotation de prise de vue (le redressement automatique doit la corriger)
    angle = 3.2 if view == "face" else -2.4
    img = img.rotate(angle, resample=Image.BICUBIC, fillcolor=tuple(int(v) for v in bg[5, 5]))
    mask_full = mask_full.rotate(angle, resample=Image.BICUBIC, fillcolor=0)
    # grain de capteur
    arr = np.asarray(img, dtype=np.float32)
    arr += rng.normal(0, 2.4, arr.shape)
    return arr, mask_full


def label_photo(w: int, h: int) -> np.ndarray:
    navy = np.array([34, 44, 72], dtype=np.float32)
    fabric = twill(w, h, 1.8)
    base = navy[None, None, :] * fabric[:, :, None] * 1.05
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB")
    lab = Image.new("RGB", (int(w * 0.56), int(h * 0.42)), (238, 234, 226))
    ld = ImageDraw.Draw(lab)
    try:
        font_big = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", int(h * 0.06))
        font_mid = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", int(h * 0.04))
        font_size = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", int(h * 0.09))
    except OSError:
        font_big = font_mid = font_size = ImageFont.load_default()
    lw, lh = lab.size
    ld.text((lw / 2, lh * 0.2), "ATELIER NORD", font=font_big, fill=(30, 34, 46), anchor="mm")
    ld.text((lw / 2, lh * 0.5), "M", font=font_size, fill=(30, 34, 46), anchor="mm")
    ld.text((lw / 2, lh * 0.78), "100% COTON", font=font_mid, fill=(60, 64, 76), anchor="mm")
    lab_np = np.asarray(lab, dtype=np.float32) * (0.95 + value_noise(lw, lh, lw // 3)[:, :, None] * 0.08)
    lab = Image.fromarray(np.clip(lab_np, 0, 255).astype(np.uint8)).rotate(-4, expand=True, fillcolor=(0, 0, 0))
    lmask = Image.new("L", (lw, lh), 255).rotate(-4, expand=True, fillcolor=0)
    img.paste(lab, (int(w * 0.2), int(h * 0.27)), lmask)
    arr = np.asarray(img, dtype=np.float32) * 0.9  # photo un peu sombre
    arr += rng.normal(0, 3, arr.shape)
    return arr


def defect_photo(w: int, h: int) -> np.ndarray:
    navy = np.array([34, 44, 72], dtype=np.float32)
    fabric = twill(w, h, 2.4)
    shade = fbm(w, h, 2, 3)
    base = navy[None, None, :] * (fabric * (0.95 + (shade - 0.5) * 0.2))[:, :, None]
    img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB")
    stain = Image.new("L", (w, h), 0)
    ImageDraw.Draw(stain).ellipse((w * 0.42, h * 0.42, w * 0.6, h * 0.55), fill=130)
    stain = stain.filter(ImageFilter.GaussianBlur(w * 0.02))
    img.paste(Image.new("RGB", (w, h), (126, 134, 152)), (0, 0), stain)
    d = ImageDraw.Draw(img)
    for i in range(0, 40, 2):
        d.line((w * 0.1 + i * w * 0.02, h * 0.86, w * 0.1 + (i + 1) * w * 0.02, h * 0.865), fill=(96, 108, 140), width=4)
    arr = np.asarray(img, dtype=np.float32)
    arr += rng.normal(0, 3, arr.shape)
    return arr


def main() -> None:
    print("parquet…")
    save_jpeg(make_parquet(), os.path.join(BG_DIR, "parquet-clair.jpg"), 84)
    print("tapis…")
    save_jpeg(make_rug(), os.path.join(BG_DIR, "tapis-blanc.jpg"), 84)

    print("tapis noir…")
    save_jpeg(make_black_rug(), os.path.join(BG_DIR, "tapis-noir.jpg"), 84)
    print("béton…")
    save_jpeg(make_concrete(), os.path.join(BG_DIR, "beton-gris.jpg"), 84)
    save_added_backgrounds()
    if os.environ.get("ONLY_BACKGROUNDS"):
        return
    print("photos de démonstration…")
    W, H = 1500, 1875
    face, face_mask = draw_garment(W, H, "face", 1)
    save_jpeg(face, os.path.join(DEMO_DIR, "short-face.jpg"), 90)
    face_mask.save(os.path.join(DEMO_DIR, "short-face-masque.png"), optimize=True)
    back, back_mask = draw_garment(W, H, "dos", 2)
    save_jpeg(back, os.path.join(DEMO_DIR, "short-dos.jpg"), 90)
    back_mask.save(os.path.join(DEMO_DIR, "short-dos-masque.png"), optimize=True)
    save_jpeg(label_photo(1200, 1200), os.path.join(DEMO_DIR, "short-etiquette.jpg"), 90)
    save_jpeg(defect_photo(1200, 1200), os.path.join(DEMO_DIR, "short-defaut.jpg"), 90)
    print("ok")


if __name__ == "__main__":
    main()
