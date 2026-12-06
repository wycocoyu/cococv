"""Unit & route tests for offline APNIC IP-based locale detection (GET /api/locale)."""
from __future__ import annotations

from fastapi.testclient import TestClient

from backend.main import app
from backend.services.ip_locale import (
    DATA_FILE,
    detect_locale_for_ip,
    detect_locale_from_request,
    extract_client_ip,
)


def test_bundled_apnic_data_file_exists_and_classifies_real_ips():
    assert DATA_FILE.is_file() and DATA_FILE.stat().st_size > 10_000

    # Mainland China & HK/TW/CN IPv4 + IPv6 -> zh
    for ip in ("114.114.114.114", "223.5.5.5", "119.29.29.29", "::ffff:223.5.5.5", "2400:3200::1"):
        res = detect_locale_for_ip(ip)
        assert res["locale"] == "zh"
        assert res["source"] == "ip"

    # Overseas IPv4 + IPv6 -> en
    for ip in ("8.8.8.8", "1.1.1.1", "140.82.114.4", "2001:4860:4860::8888"):
        res = detect_locale_for_ip(ip)
        assert res["locale"] == "en"
        assert res["source"] == "ip"

    # Loopback & private LAN -> local fallback
    for ip in ("127.0.0.1", "::1", "10.0.0.5", "192.168.1.20", None, "not-an-ip"):
        res = detect_locale_for_ip(ip)
        assert res["locale"] is None
        assert res["source"] == "local"


def test_extract_client_ip_prefers_leftmost_public_xff():
    ip = extract_client_ip(
        {"X-Forwarded-For": "10.0.0.2, 223.5.5.5, 172.16.0.1", "X-Real-IP": "8.8.8.8"},
        "127.0.0.1",
    )
    assert ip == "223.5.5.5"

    ip_real = extract_client_ip({"X-Real-IP": "8.8.8.8"}, "127.0.0.1")
    assert ip_real == "8.8.8.8"


def test_cdn_country_header_overrides_ip():
    assert detect_locale_from_request({"CF-IPCountry": "CN"}, "8.8.8.8") == {
        "locale": "zh",
        "country": "CN",
        "source": "header",
    }
    assert detect_locale_from_request({"CF-IPCountry": "TW"}, "8.8.8.8") == {
        "locale": "zh",
        "country": "TW",
        "source": "header",
    }
    assert detect_locale_from_request({"X-Country-Code": "US"}, "223.5.5.5") == {
        "locale": "en",
        "country": "US",
        "source": "header",
    }
    # Ignored placeholder country code falls back to IP lookup
    res = detect_locale_from_request({"CF-IPCountry": "XX", "X-Real-IP": "223.5.5.5"}, "127.0.0.1")
    assert res == {"locale": "zh", "country": "CN_REGION", "source": "ip"}


def test_get_api_locale_endpoint_returns_no_store_and_expected_locale():
    client = TestClient(app)

    r_cn = client.get("/api/locale", headers={"X-Forwarded-For": "223.5.5.5"})
    assert r_cn.status_code == 200
    assert "no-store" in r_cn.headers.get("cache-control", "")
    assert r_cn.json() == {"locale": "zh", "country": "CN_REGION", "source": "ip"}

    r_us = client.get("/api/locale", headers={"X-Forwarded-For": "8.8.8.8"})
    assert r_us.status_code == 200
    assert r_us.json() == {"locale": "en", "country": "OVERSEAS", "source": "ip"}

    r_local = client.get("/api/locale")
    assert r_local.status_code == 200
    assert r_local.json()["source"] == "local"
    assert r_local.json()["locale"] is None
