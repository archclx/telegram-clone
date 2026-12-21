"""Generate stable DiceBear images on this device, including in offline mode."""

from functools import lru_cache
from hashlib import blake2s
from importlib.resources import files
import re

from dicebear import Avatar, Style
from flask import Blueprint, Response, abort

avatars = Blueprint("avatars", __name__)
STYLES = {
    kind: Style.from_json(files("dicebear_styles").joinpath(f"{name}.json").read_text("utf-8"))
    for kind, name in (("account", "lorelei"), ("channel", "shapes"))
}


def avatar_url(kind: str, telegram_id: int) -> str:
    # Keep raw Telegram IDs out of image URLs and access logs.
    seed = blake2s(f"{kind}:{telegram_id}".encode(), digest_size=8).hexdigest()
    return f"/avatars/{kind}/{seed}.svg"


@lru_cache(maxsize=512)
def _svg(kind: str, seed: str) -> str:
    options = {"seed": seed, "size": 96}
    if kind == "account":
        options["backgroundColor"] = ["dbe8ff", "ceeae2", "fce2c5"]
    return Avatar(STYLES[kind], options).to_string()


@avatars.get("/avatars/<kind>/<seed>.svg")
def image(kind, seed):
    if kind not in STYLES or not re.fullmatch("[0-9a-f]{16}", seed):
        abort(404)
    return Response(_svg(kind, seed), mimetype="image/svg+xml",
                    headers={"Cache-Control": "private, max-age=86400"})
