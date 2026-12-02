"""Build WebP thumbnails from a private export-listing-photos.js archive."""

import argparse
import hashlib
import io
import json
import re
from pathlib import Path

from PIL import Image, ImageOps

FILE_NAME = re.compile(r"([a-f0-9]{64})\.(jpeg|png|gif|webp)")
THUMBNAIL_SIZE = (480, 480)
MAX_INPUT_BYTES = 9_000_000


def create_thumbnails(archive):
    archive = archive.resolve(strict=True)
    manifest = json.loads((archive / "manifest.json").read_text(encoding="utf-8"))
    if manifest.get("version") != 1 or not isinstance(manifest.get("photos"), list):
        raise ValueError("Unsupported photo manifest")

    output = archive / "thumbnails"
    output.mkdir(mode=0o700, exist_ok=False)
    images = {}
    Image.MAX_IMAGE_PIXELS = 50_000_000

    for photo in manifest["photos"]:
        name = photo["file"]
        match = FILE_NAME.fullmatch(name)
        if not match or match[1] != photo["sha256"]:
            raise ValueError("Invalid source filename or hash")
        if name in images:
            continue

        source = archive / name
        if source.is_symlink() or source.resolve(strict=True).parent != archive:
            raise ValueError("Photo must be stored inside the archive")
        with source.open("rb") as file:
            content = file.read(MAX_INPUT_BYTES + 1)
        if len(content) > MAX_INPUT_BYTES or hashlib.sha256(content).hexdigest() != photo["sha256"]:
            raise ValueError(f"Invalid source photo: {name}")

        with Image.open(io.BytesIO(content), formats=("JPEG", "PNG", "GIF", "WEBP")) as original:
            if original.width * original.height > Image.MAX_IMAGE_PIXELS:
                raise ValueError(f"Photo exceeds the pixel limit: {name}")
            oriented = ImageOps.exif_transpose(original)
            oriented.thumbnail(THUMBNAIL_SIZE, Image.Resampling.LANCZOS)
            mode = "RGBA" if "A" in oriented.getbands() or "transparency" in oriented.info else "RGB"
            thumbnail = oriented.convert(mode)
            thumbnail.info.clear()
            buffer = io.BytesIO()
            thumbnail.save(buffer, format="WEBP", quality=82)
            data = buffer.getvalue()

        filename = match[1] + ".webp"
        (output / filename).write_bytes(data)
        images[name] = {
            "file": filename,
            "sha256": hashlib.sha256(data).hexdigest(),
            "width": thumbnail.width,
            "height": thumbnail.height,
            "bytes": len(data),
        }

    (output / "manifest.json").write_text(
        json.dumps({"version": 1, "thumbnails": images}, indent=2) + "\n",
        encoding="utf-8",
    )
    return images


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    args = parser.parse_args()
    try:
        images = create_thumbnails(args.archive)
    except (OSError, ValueError, TypeError, KeyError, Image.DecompressionBombError) as error:
        parser.exit(1, f"Thumbnail generation failed: {error}\n")
    print(json.dumps({"thumbnails": len(images), "bytes": sum(item["bytes"] for item in images.values())}))
