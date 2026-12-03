"""Local image cropping, resizing, transparency normalization, and format optimization for CLI/Skills."""
from __future__ import annotations

import base64
import os
import tempfile
from io import BytesIO
from pathlib import Path
from typing import Any

_ASPECT_RATIOS: dict[str, tuple[int, int]] = {
    "1:1": (1, 1),
    "3:4": (3, 4),
    "4:3": (4, 3),
}


def _atomic_write_bytes(output_path: Path, data: bytes) -> None:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".img_opt_", suffix=".tmp", dir=str(output_path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
        os.replace(tmp_path, output_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def _has_alpha(img: Any) -> bool:
    return img.mode in ("RGBA", "LA", "PA") or (img.mode == "P" and "transparency" in img.info)


def _center_crop_aspect(img: Any, aspect: str) -> Any:
    if aspect == "keep":
        return img
    ratio_pair = _ASPECT_RATIOS.get(aspect)
    if not ratio_pair:
        raise ValueError(f"Unsupported aspect ratio '{aspect}': expected keep, 1:1, 3:4, or 4:3")
    rw, rh = ratio_pair
    w, h = img.size
    if w <= 0 or h <= 0:
        return img
    target_ratio = rw / rh
    current_ratio = w / h
    if abs(current_ratio - target_ratio) < 1e-3:
        return img
    if current_ratio > target_ratio:
        new_w = max(1, int(round(h * target_ratio)))
        left = max(0, (w - new_w) // 2)
        return img.crop((left, 0, left + new_w, h))
    new_h = max(1, int(round(w / target_ratio)))
    top = max(0, (h - new_h) // 2)
    return img.crop((0, top, w, top + new_h))


def _trim_transparent_margin(img: Any) -> Any:
    if not _has_alpha(img):
        return img
    rgba = img.convert("RGBA")
    bbox = rgba.getchannel("A").getbbox()
    if bbox is None:
        return rgba
    return rgba.crop(bbox)


def _encode_image_bytes(
    img: Any,
    *,
    fmt: Literal["png", "jpeg"],
    quality: int,
    max_bytes: int,
) -> tuple[bytes, int, int]:
    from PIL import Image

    work = img
    if fmt == "jpeg":
        if _has_alpha(work):
            rgba = work.convert("RGBA")
            bg = Image.new("RGB", rgba.size, (255, 255, 255))
            bg.paste(rgba, mask=rgba.getchannel("A"))
            work = bg
        else:
            work = work.convert("RGB")

        qualities = [q for q in (quality, 84, 76, 68, 60) if q <= quality]
        if not qualities:
            qualities = [max(40, min(95, quality))]
        best_bytes = b""
        for q in qualities:
            buf = BytesIO()
            work.save(buf, format="JPEG", quality=q, optimize=True)
            best_bytes = buf.getvalue()
            if len(best_bytes) <= max_bytes:
                return best_bytes, work.size[0], work.size[1]
        return best_bytes, work.size[0], work.size[1]

    # PNG path (preserves alpha when present)
    if _has_alpha(work):
        work = work.convert("RGBA")
    elif work.mode not in ("RGB", "L"):
        work = work.convert("RGB")

    for _ in range(4):
        buf = BytesIO()
        work.save(buf, format="PNG", optimize=True)
        raw = buf.getvalue()
        if len(raw) <= max_bytes or max(work.size) <= 128:
            return raw, work.size[0], work.size[1]
        nw = max(64, int(work.size[0] * 0.85))
        nh = max(64, int(work.size[1] * 0.85))
        work = work.resize((nw, nh), Image.Resampling.LANCZOS)
    return raw, work.size[0], work.size[1]


def optimize_local_image(
    src_path: Path | str,
    output_path: Path | str | None = None,
    *,
    kind: str = "photo",
    aspect: str = "keep",
    max_dim: int | None = None,
    output_format: str = "auto",
    quality: int = 88,
    max_bytes: int | None = None,
    trim_alpha: bool = True,
    emit_data_uri: bool = False,
    force: bool = False,
) -> dict[str, Any]:
    """Crop, resize, strip EXIF, and transcode a local image for XeLaTeX/HTML resumes."""
    from PIL import Image, ImageOps

    src = Path(src_path)
    if not src.is_file():
        raise FileNotFoundError(f"Source image file not found: {src}")

    if kind not in ("photo", "logo"):
        raise ValueError(f"Invalid kind '{kind}': expected 'photo' or 'logo'")
    if aspect not in ("keep", "1:1", "3:4", "4:3"):
        raise ValueError(f"Invalid aspect '{aspect}': expected keep, 1:1, 3:4, or 4:3")
    if output_format not in ("auto", "png", "jpeg"):
        raise ValueError(f"Invalid output_format '{output_format}': expected auto, png, or jpeg")

    eff_fmt: Literal["png", "jpeg"]
    if output_format == "auto":
        eff_fmt = "jpeg" if kind == "photo" else "png"
    else:
        eff_fmt = output_format

    eff_max_dim = max_dim if max_dim is not None else (720 if kind == "photo" else 256)
    if eff_max_dim < 32 or eff_max_dim > 4096:
        raise ValueError(f"max_dim out of range (32..4096): {eff_max_dim}")

    eff_max_bytes = max_bytes if max_bytes is not None else (512 * 1024 if kind == "photo" else 256 * 1024)

    out: Path | None = Path(output_path) if output_path is not None else None
    if out is not None and out.exists() and not force:
        raise FileExistsError(f"Target file already exists: {out} (use --force to overwrite)")

    original_bytes = src.stat().st_size

    with Image.open(src) as opened:
        img = ImageOps.exif_transpose(opened)
        img.load()

    if kind == "logo" and trim_alpha:
        img = _trim_transparent_margin(img)

    img = _center_crop_aspect(img, aspect)

    w, h = img.size
    if max(w, h) > eff_max_dim:
        scale = eff_max_dim / float(max(w, h))
        new_size = (max(1, int(round(w * scale))), max(1, int(round(h * scale))))
        img = img.resize(new_size, Image.Resampling.LANCZOS)

    encoded, final_w, final_h = _encode_image_bytes(
        img,
        fmt=eff_fmt,
        quality=max(40, min(95, int(quality))),
        max_bytes=eff_max_bytes,
    )

    if out is not None:
        _atomic_write_bytes(out, encoded)

    result: dict[str, Any] = {
        "ok": True,
        "source": str(src),
        "output": str(out) if out is not None else None,
        "kind": kind,
        "format": eff_fmt,
        "width": final_w,
        "height": final_h,
        "bytes": len(encoded),
        "original_bytes": original_bytes,
    }
    if emit_data_uri:
        mime = "image/jpeg" if eff_fmt == "jpeg" else "image/png"
        b64 = base64.b64encode(encoded).decode("ascii")
        result["data_uri"] = f"data:{mime};base64,{b64}"
    return result
