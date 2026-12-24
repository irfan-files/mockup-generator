from pathlib import Path
from typing import Any, Dict, Tuple
from PIL import Image, ImageDraw, ImageOps


def _fit_artwork(artwork: Image.Image, target_w: int, target_h: int, fit_mode: str) -> Image.Image:
    """Resize artwork cleanly without distorting aspect ratio unless stretch is requested."""
    art = artwork.convert("RGBA")
    if fit_mode == "stretch":
        return art.resize((target_w, target_h), Image.Resampling.LANCZOS)
    if fit_mode == "fit":
        fitted = ImageOps.contain(art, (target_w, target_h), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (target_w, target_h), (0, 0, 0, 0))
        ox = (target_w - fitted.width) // 2
        oy = (target_h - fitted.height) // 2
        canvas.paste(fitted, (ox, oy), fitted)
        return canvas
    # Default: fill / crop preserving aspect ratio
    return ImageOps.fit(art, (target_w, target_h), Image.Resampling.LANCZOS)


def build_skin_mask(
    profile: Dict[str, Any],
    width: int,
    height: int,
    cutout_mode: str = "per_lens",
) -> Image.Image:
    """
    Create a crisp grayscale alpha mask in normalized 0..1 coordinates:
    - White (255) inside the smartphone rear body rounded rectangle.
    - Black (0) inside every camera lens, flash, sensor, or polygon cutout.
    - When cutout_mode == 'per_lens' (default), camera_module islands stay covered
      by vinyl skin while individual lenses, flash, and sensors remain uncovered.
    """
    mask = Image.new("L", (width, height), 0)
    draw = ImageDraw.Draw(mask)

    body = profile["body"]
    bx0 = int(round(body["x"] * width))
    by0 = int(round(body["y"] * height))
    bx1 = int(round((body["x"] + body["width"]) * width))
    by1 = int(round((body["y"] + body["height"]) * height))
    br = int(round(body.get("corner_radius", 0.06) * width))

    draw.rounded_rectangle([bx0, by0, bx1, by1], radius=br, fill=255)

    for cutout in profile.get("cutouts", []):
        if cutout_mode == "per_lens" and cutout.get("purpose") == "camera_module":
            continue
        ctype = cutout.get("type", "circle")
        if ctype == "circle":
            cx = cutout["x"] * width
            cy = cutout["y"] * height
            r = cutout.get("radius", 0.035) * width
            draw.ellipse([cx - r, cy - r, cx + r, cy + r], fill=0)
        elif ctype == "rounded_rect":
            rx0 = int(round(cutout["x"] * width))
            ry0 = int(round(cutout["y"] * height))
            rx1 = int(round((cutout["x"] + cutout.get("width", 0.25)) * width))
            ry1 = int(round((cutout["y"] + cutout.get("height", 0.16)) * height))
            rr = int(round(cutout.get("corner_radius", 0.04) * width))
            draw.rounded_rectangle([rx0, ry0, rx1, ry1], radius=rr, fill=0)
        elif ctype == "polygon":
            pts = [(p["x"] * width, p["y"] * height) for p in cutout.get("points", [])]
            if len(pts) >= 3:
                draw.polygon(pts, fill=0)

    return mask


def render_flat_2d_mockup(
    profile: Dict[str, Any],
    artwork_img: Image.Image,
    reference_img: Image.Image,
    output_size: Tuple[int, int] | None = None,
    fit_mode: str = "fill",
    bg_color: Tuple[int, int, int] = (255, 255, 255),
    cutout_mode: str = "per_lens",
) -> Image.Image:
    """
    Deterministic Straight Rear View Flat 2D renderer.
    Leaves camera lenses, flash, and sensor pixels from the underlying
    reference photo 100% unobstructed by the Garskin artwork layer.
    In 'per_lens' mode, artwork wraps across the rear body and camera island
    glass while individual lenses, flash, and sensors remain sharply uncovered.
    """
    cw = output_size[0] if output_size else int(profile["canvas"]["width"])
    ch = output_size[1] if output_size else int(profile["canvas"]["height"])

    base = Image.new("RGBA", (cw, ch), (*bg_color, 255))
    ref_resized = reference_img.convert("RGBA").resize((cw, ch), Image.Resampling.LANCZOS)

    # Clip reference strictly to body silhouette on clean studio background
    body_only = Image.new("L", (cw, ch), 0)
    bdraw = ImageDraw.Draw(body_only)
    body = profile["body"]
    bx0 = int(round(body["x"] * cw))
    by0 = int(round(body["y"] * ch))
    bx1 = int(round((body["x"] + body["width"]) * cw))
    by1 = int(round((body["y"] + body["height"]) * ch))
    br = int(round(body.get("corner_radius", 0.06) * cw))
    bdraw.rounded_rectangle([bx0, by0, bx1, by1], radius=br, fill=255)
    base.paste(ref_resized, (0, 0), body_only)

    # Place resized artwork inside body bounds
    bw = max(1, bx1 - bx0)
    bh = max(1, by1 - by0)
    fitted_art = _fit_artwork(artwork_img, bw, bh, fit_mode)
    art_layer = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    art_layer.paste(fitted_art, (bx0, by0), fitted_art)

    # Apply skin mask (body minus camera/flash/sensor cutouts)
    skin_mask = build_skin_mask(profile, cw, ch, cutout_mode=cutout_mode)
    base.paste(art_layer, (0, 0), skin_mask)

    # In per_lens mode, draw subtle translucent island bezel so camera bump stays crisp
    if cutout_mode == "per_lens":
        overlay = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        odraw = ImageDraw.Draw(overlay)
        stroke_w = max(2, int(round(cw * 0.0025)))
        for cutout in profile.get("cutouts", []):
            if cutout.get("purpose") == "camera_module" and cutout.get("type") == "rounded_rect":
                rx0 = int(round(cutout["x"] * cw))
                ry0 = int(round(cutout["y"] * ch))
                rx1 = int(round((cutout["x"] + cutout.get("width", 0.25)) * cw))
                ry1 = int(round((cutout["y"] + cutout.get("height", 0.16)) * ch))
                rr = int(round(cutout.get("corner_radius", 0.04) * cw))
                odraw.rounded_rectangle(
                    [rx0, ry0, rx1, ry1],
                    radius=rr,
                    fill=(255, 255, 255, 20),
                    outline=(255, 255, 255, 115),
                    width=stroke_w,
                )
        base = Image.alpha_composite(base, overlay)

    return base


def save_mockup(
    image: Image.Image,
    output_path: str,
    fmt: str = "png",
    jpg_quality: int = 92,
) -> Path:
    dest = Path(output_path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    if fmt.lower() in ("jpg", "jpeg"):
        image.convert("RGB").save(str(dest), format="JPEG", quality=jpg_quality, optimize=True)
    else:
        image.save(str(dest), format="PNG", optimize=True)
    return dest
