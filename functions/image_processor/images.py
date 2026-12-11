import warnings
from io import BytesIO

from PIL import Image, ImageOps

MIME = {"JPEG": "image/jpeg", "PNG": "image/png", "WEBP": "image/webp"}
MAX_EDGE = 8192
MAX_PIXELS = 24_000_000


class InvalidImage(Exception):
    """An immutable input failed content or resource validation."""


def derivatives(raw: bytes, media_type: str) -> tuple[bytes, bytes]:
    # Explicitly check dimensions before decode; Pillow's own bomb warning is a second guard.
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(BytesIO(raw), formats=list(MIME)) as source:
                if (
                    MIME.get(source.format) != media_type
                    or max(source.size) > MAX_EDGE
                    or source.width * source.height > MAX_PIXELS
                    or getattr(source, "n_frames", 1) != 1
                ):
                    raise InvalidImage
                oriented = ImageOps.exif_transpose(source)
                oriented.thumbnail((2048, 2048), Image.Resampling.LANCZOS)
                mode = (
                    "RGBA"
                    if "A" in oriented.getbands() or "transparency" in oriented.info
                    else "RGB"
                )
                clean = Image.new(mode, oriented.size)
                clean.paste(oriented.convert(mode))
                display = encode(clean)
                clean.thumbnail((900, 900), Image.Resampling.LANCZOS)
                return display, encode(clean)
    except (
        OSError,
        SyntaxError,
        ValueError,
        OverflowError,
        Image.DecompressionBombError,
        Image.DecompressionBombWarning,
    ) as error:
        raise InvalidImage from error


def encode(image):
    output = BytesIO()
    image.save(output, "WEBP", quality=84, method=4)
    return output.getvalue()
