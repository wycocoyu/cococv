"""Offline IP-based locale detection (zh for CN/HK/MO/TW, en for overseas).

Zero external HTTP calls and zero third-party packages:
1. Trusted CDN country headers (CF-IPCountry / X-Country-Code / X-GeoIP-Country) if present.
2. Offline binary-search lookup against bundled APNIC CN/HK/MO/TW IPv4 + IPv6 ranges.
3. Private/loopback/unparseable IPs return locale=None (source='local') so clients fall back cleanly.
"""
from __future__ import annotations

from bisect import bisect_right
from functools import lru_cache
import gzip
import ipaddress
import struct
from pathlib import Path
from typing import Mapping, Optional

ZH_COUNTRY_CODES = frozenset({"CN", "HK", "MO", "TW"})
_GEO_HEADERS = ("cf-ipcountry", "x-country-code", "x-geoip-country")
_IGNORED_GEO_VALUES = frozenset({"", "XX", "T1", "UNKNOWN"})
DATA_FILE = Path(__file__).resolve().parents[1] / "data" / "zh_ip_ranges.bin.gz"


class _RangeIndex:
    __slots__ = ("v4_starts", "v4_ends", "v6_starts", "v6_ends")

    def __init__(
        self,
        v4_starts: list[int],
        v4_ends: list[int],
        v6_starts: list[int],
        v6_ends: list[int],
    ) -> None:
        self.v4_starts = v4_starts
        self.v4_ends = v4_ends
        self.v6_starts = v6_starts
        self.v6_ends = v6_ends

    def contains_v4(self, ip_int: int) -> bool:
        idx = bisect_right(self.v4_starts, ip_int) - 1
        return idx >= 0 and ip_int <= self.v4_ends[idx]

    def contains_v6(self, ip_int: int) -> bool:
        idx = bisect_right(self.v6_starts, ip_int) - 1
        return idx >= 0 and ip_int <= self.v6_ends[idx]


@lru_cache(maxsize=1)
def _load_range_index(path: Path = DATA_FILE) -> _RangeIndex:
    if not path.is_file():
        return _RangeIndex([], [], [], [])
    with gzip.open(path, "rb") as fh:
        raw = fh.read()
    if len(raw) < 13:
        return _RangeIndex([], [], [], [])
    magic, version, v4_count, v6_count = struct.unpack_from(">4sBII", raw, 0)
    if magic != b"CCIP" or version != 1:
        return _RangeIndex([], [], [], [])

    offset = 13
    v4_starts: list[int] = []
    v4_ends: list[int] = []
    for _ in range(v4_count):
        s, e = struct.unpack_from(">II", raw, offset)
        v4_starts.append(s)
        v4_ends.append(e)
        offset += 8

    v6_starts: list[int] = []
    v6_ends: list[int] = []
    for _ in range(v6_count):
        s_hi, s_lo, e_hi, e_lo = struct.unpack_from(">QQQQ", raw, offset)
        v6_starts.append((s_hi << 64) | s_lo)
        v6_ends.append((e_hi << 64) | e_lo)
        offset += 32

    return _RangeIndex(v4_starts, v4_ends, v6_starts, v6_ends)


def _parse_ip(raw: str) -> Optional[ipaddress.IPv4Address | ipaddress.IPv6Address]:
    text = (raw or "").strip()
    if not text:
        return None
    if text.startswith("[") and "]" in text:
        text = text[1 : text.index("]")]
    elif text.count(":") == 1 and "." in text:
        text = text.split(":", 1)[0]
    try:
        addr = ipaddress.ip_address(text)
    except ValueError:
        return None
    if isinstance(addr, ipaddress.IPv6Address) and addr.ipv4_mapped is not None:
        return addr.ipv4_mapped
    return addr


def _is_public_ip(addr: ipaddress.IPv4Address | ipaddress.IPv6Address) -> bool:
    return bool(
        addr.is_global
        and not addr.is_private
        and not addr.is_loopback
        and not addr.is_link_local
        and not addr.is_multicast
        and not addr.is_reserved
        and not addr.is_unspecified
    )


def extract_client_ip(headers: Mapping[str, str], client_host: Optional[str]) -> Optional[str]:
    lowered = {k.lower(): v for k, v in headers.items()}

    # Prefer X-Forwarded-For leftmost public IP (standard behind Nginx/CDN), then X-Real-IP, then socket peer.
    candidates: list[str] = []
    xff = lowered.get("x-forwarded-for", "")
    if xff:
        candidates.extend(part.strip() for part in xff.split(",") if part.strip())
    x_real = lowered.get("x-real-ip", "").strip()
    if x_real:
        candidates.append(x_real)
    if client_host:
        candidates.append(client_host.strip())

    first_valid: Optional[str] = None
    for raw in candidates:
        addr = _parse_ip(raw)
        if addr is None:
            continue
        if first_valid is None:
            first_valid = str(addr)
        if _is_public_ip(addr):
            return str(addr)
    return first_valid


def detect_locale_for_ip(ip_str: Optional[str], *, data_path: Path = DATA_FILE) -> dict[str, Optional[str]]:
    if not ip_str:
        return {"locale": None, "country": None, "source": "local"}
    addr = _parse_ip(ip_str)
    if addr is None or not _is_public_ip(addr):
        return {"locale": None, "country": None, "source": "local"}

    index = _load_range_index(data_path)
    if not index.v4_starts and not index.v6_starts:
        return {"locale": None, "country": None, "source": "unavailable"}

    is_zh = (
        index.contains_v4(int(addr))
        if isinstance(addr, ipaddress.IPv4Address)
        else index.contains_v6(int(addr))
    )
    if is_zh:
        return {"locale": "zh", "country": "CN_REGION", "source": "ip"}
    return {"locale": "en", "country": "OVERSEAS", "source": "ip"}


def detect_locale_from_request(
    headers: Mapping[str, str],
    client_host: Optional[str],
    *,
    data_path: Path = DATA_FILE,
) -> dict[str, Optional[str]]:
    lowered = {k.lower(): v for k, v in headers.items()}
    for header in _GEO_HEADERS:
        code = (lowered.get(header) or "").strip().upper()
        if len(code) == 2 and code.isalpha() and code not in _IGNORED_GEO_VALUES:
            return {
                "locale": "zh" if code in ZH_COUNTRY_CODES else "en",
                "country": code,
                "source": "header",
            }

    client_ip = extract_client_ip(lowered, client_host)
    return detect_locale_for_ip(client_ip, data_path=data_path)
