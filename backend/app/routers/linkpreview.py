"""Link previews: GET /api/link-preview?url=... returns the page's title, description and image.

The browser can't read other websites (CORS), so the server fetches the page.
Because the server fetches URLs that users type, it guards against SSRF:
only http/https, only public IP addresses (no localhost / private network /
cloud metadata), a short timeout, a size limit and no redirects to private hosts.
"""

import ipaddress
import socket
import urllib.request
from html import unescape
from html.parser import HTMLParser
from urllib.parse import urljoin, urlparse

from fastapi import APIRouter, Depends, HTTPException

from ..auth import get_current_user

router = APIRouter(prefix="/api", tags=["link-preview"])

MAX_BYTES = 512 * 1024
TIMEOUT = 5


def is_public_host(host: str) -> bool:
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return False
    for info in infos:
        ip = ipaddress.ip_address(info[4][0])
        if not ip.is_global:
            return False
    return True


def check_url(url: str) -> None:
    parts = urlparse(url)
    if parts.scheme not in ("http", "https") or not parts.hostname:
        raise HTTPException(status_code=422, detail="Unsupported link")
    if not is_public_host(parts.hostname):
        raise HTTPException(status_code=422, detail="Link can't be previewed")


class _SafeRedirects(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        check_url(newurl)  # every hop must also be public
        return super().redirect_request(req, fp, code, msg, headers, newurl)


_opener = urllib.request.build_opener(_SafeRedirects)


class _MetaParser(HTMLParser):
    """Collects <meta property="og:*">, <meta name="description"> and <title>."""

    def __init__(self) -> None:
        super().__init__()
        self.meta: dict[str, str] = {}
        self.title = ""
        self._in_title = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "meta":
            key = (a.get("property") or a.get("name") or "").lower()
            if key and a.get("content") and key not in self.meta:
                self.meta[key] = a["content"].strip()
        elif tag == "title":
            self._in_title = True

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False

    def handle_data(self, data):
        if self._in_title:
            self.title += data


def fetch_preview(url: str) -> dict:
    check_url(url)
    req = urllib.request.Request(
        url, headers={"User-Agent": "Mozilla/5.0 (link preview)"}
    )
    try:
        with _opener.open(req, timeout=TIMEOUT) as res:
            if "html" not in res.headers.get("Content-Type", ""):
                raise HTTPException(status_code=422, detail="No preview available")
            html = res.read(MAX_BYTES).decode(
                res.headers.get_content_charset() or "utf-8", "replace"
            )
            final_url = res.geturl()
    except HTTPException:
        raise
    except Exception:
        raise HTTPException(status_code=422, detail="No preview available")
    p = _MetaParser()
    p.feed(html)
    m = p.meta
    title = m.get("og:title") or m.get("twitter:title") or p.title.strip()
    if not title:
        raise HTTPException(status_code=422, detail="No preview available")
    image = m.get("og:image") or m.get("twitter:image")
    return {
        "url": url,
        "title": unescape(title)[:300],
        "description": unescape(m.get("og:description") or m.get("description") or "")[
            :600
        ]
        or None,
        "image": urljoin(final_url, image)[:2048] if image else None,
        "domain": urlparse(final_url).hostname,
    }


@router.get("/link-preview")
def link_preview(url: str, _user=Depends(get_current_user)):
    return fetch_preview(url.strip())
