#!/usr/bin/env python3
"""Build compact offline APNIC CN/HK/MO/TW IPv4+IPv6 range binary for IP locale detection.

Output format (gzip-compressed binary):
  Header: magic b"CCIP" (4B) + version u8 (1B) + v4_count u32 (4B) + v6_count u32 (4B)
  IPv4 entries: sorted, merged (start_u32, end_u32) pairs (>II)
  IPv6 entries: sorted, merged (start_hi_u64, start_lo_u64, end_hi_u64, end_lo_u64) tuples (>QQQQ)
"""
from __future__ import annotations

import gzip
import ipaddress
import struct
import urllib.request
from pathlib import Path

APNIC_URL = "https://ftp.apnic.net/stats/apnic/delegated-apnic-extended-latest"
ZH_COUNTRIES = frozenset({"CN", "HK", "MO", "TW"})
VALID_STATUS = frozenset({"allocated", "assigned"})
REPO_ROOT = Path(__file__).resolve().parents[1]
OUTPUT_PATH = REPO_ROOT / "backend" / "data" / "zh_ip_ranges.bin.gz"


def merge_intervals(intervals: list[tuple[int, int]]) -> list[tuple[int, int]]:
    if not intervals:
        return []
    intervals.sort()
    merged: list[tuple[int, int]] = [intervals[0]]
    for start, end in intervals[1:]:
        prev_start, prev_end = merged[-1]
        if start <= prev_end + 1:
            if end > prev_end:
                merged[-1] = (prev_start, end)
        else:
            merged.append((start, end))
    return merged


def build_from_apnic_text(text: str) -> tuple[list[tuple[int, int]], list[tuple[int, int]]]:
    v4_raw: list[tuple[int, int]] = []
    v6_raw: list[tuple[int, int]] = []

    for line in text.splitlines():
        if not line or line.startswith("#"):
            continue
        parts = line.split("|")
        if len(parts) < 7:
            continue
        _registry, cc, rtype, start_str, value_str, _date, status = parts[:7]
        if cc not in ZH_COUNTRIES or status not in VALID_STATUS:
            continue
        if rtype == "ipv4":
            start_int = int(ipaddress.IPv4Address(start_str))
            count = int(value_str)
            if count > 0:
                v4_raw.append((start_int, start_int + count - 1))
        elif rtype == "ipv6":
            prefix_len = int(value_str)
            net = ipaddress.IPv6Network(f"{start_str}/{prefix_len}", strict=False)
            v6_raw.append((int(net.network_address), int(net.broadcast_address)))

    return merge_intervals(v4_raw), merge_intervals(v6_raw)


def pack_ranges(v4: list[tuple[int, int]], v6: list[tuple[int, int]]) -> bytes:
    chunks = [struct.pack(">4sBII", b"CCIP", 1, len(v4), len(v6))]
    for s, e in v4:
        chunks.append(struct.pack(">II", s, e))
    mask64 = (1 << 64) - 1
    for s, e in v6:
        chunks.append(struct.pack(">QQQQ", s >> 64, s & mask64, e >> 64, e & mask64))
    return b"".join(chunks)


def main() -> None:
    req = urllib.request.Request(APNIC_URL, headers={"User-Agent": "CocoCV-IP-Builder/1.0"})
    with urllib.request.urlopen(req, timeout=30) as resp:
        text = resp.read().decode("utf-8", errors="ignore")

    v4, v6 = build_from_apnic_text(text)
    if len(v4) < 1000:
        raise RuntimeError(f"Unexpectedly small APNIC IPv4 range count: {len(v4)}")

    raw = pack_ranges(v4, v6)
    OUTPUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    with gzip.open(OUTPUT_PATH, "wb", compresslevel=9) as fh:
        fh.write(raw)

    print(
        f"Wrote {OUTPUT_PATH} | ipv4_ranges={len(v4)} ipv6_ranges={len(v6)} "
        f"raw={len(raw)}B gz={OUTPUT_PATH.stat().st_size}B"
    )


if __name__ == "__main__":
    main()
