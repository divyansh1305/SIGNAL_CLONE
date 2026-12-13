"""GIF search through GIPHY (Tenor's API was shut down in June 2026).

- The browser never sees the API key: it calls /api/gifs/..., and this server adds
  GIPHY_API_KEY and returns only the fields the picker needs.
- Results are cached in memory for 10 minutes per query, because new GIPHY keys
  are limited to 100 calls an hour and many users search the same words.
- Without a key the endpoints answer 503 with a clear message, so the rest of the
  app is unaffected; if GIPHY is down they answer 502.
"""

import json
import os
import time
import urllib.parse
import urllib.request

from fastapi import APIRouter, Depends, HTTPException, Query

from ..auth import get_current_user

router = APIRouter(prefix="/api/gifs", tags=["gifs"])

GIPHY = "https://api.giphy.com/v1/gifs"
CACHE_SECONDS = 600
_cache: dict[str, tuple[float, list[dict]]] = {}  # "path?query" -> (saved at, results)


def _key() -> str:
    key = os.getenv("GIPHY_API_KEY", "").strip()
    if not key:
        raise HTTPException(
            status_code=503, detail="GIFs need a GIPHY API key (GIPHY_API_KEY)"
        )
    return key


def _simplify(item: dict) -> dict | None:
    imgs = item.get("images", {})
    small = imgs.get("fixed_width") or {}
    full = imgs.get("original") or {}
    if not small.get("url"):
        return None
    return {
        "id": item.get("id"),
        "title": item.get("title") or "GIF",
        "preview": small.get("mp4") or small.get("url"),
        "url": full.get("mp4") or full.get("url") or small.get("url"),
        "width": int(small.get("width") or 200),
        "height": int(small.get("height") or 150),
    }


def _call(path: str, params: dict) -> list[dict]:
    key = _key()
    cache_key = f"{path}?{urllib.parse.urlencode(sorted(params.items())).lower()}"
    hit = _cache.get(cache_key)
    if hit and time.monotonic() - hit[0] < CACHE_SECONDS:
        return hit[1]
    params = {**params, "api_key": key, "rating": "pg-13", "limit": 24}
    url = f"{GIPHY}/{path}?{urllib.parse.urlencode(params)}"
    try:
        with urllib.request.urlopen(url, timeout=8) as res:
            data = json.load(res)
    except Exception:
        raise HTTPException(status_code=502, detail="GIPHY is not reachable right now")
    results = [g for g in (_simplify(i) for i in data.get("data", [])) if g]
    if len(_cache) > 500:  # keep memory bounded
        _cache.clear()
    _cache[cache_key] = (time.monotonic(), results)
    return results


@router.get("/trending")
def trending(_user=Depends(get_current_user)):
    return _call("trending", {})


@router.get("/search")
def search(
    q: str = Query(min_length=1, max_length=50), _user=Depends(get_current_user)
):
    return _call("search", {"q": q})
