"""Client IP trust: spoofed X-Forwarded-For entries must not win."""
from types import SimpleNamespace

from app.core.config import settings
from app.services.rate_limit import client_ip


def _request(headers: dict[str, str], host: str = "203.0.113.9"):
    return SimpleNamespace(headers={k.lower(): v for k, v in headers.items()},
                           client=SimpleNamespace(host=host))


def test_rightmost_forwarded_hop_is_the_connecting_address():
    req = _request({"X-Forwarded-For": "198.51.100.1, 203.0.113.5"})
    assert client_ip(req) == "203.0.113.5"


def test_invalid_forwarded_header_falls_back_to_peer(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_SECRET", None)
    req = _request({"X-Forwarded-For": "not-an-ip"}, host="203.0.113.9")
    assert client_ip(req) == "203.0.113.9"


def test_trusted_proxy_header_requires_matching_secret(monkeypatch):
    monkeypatch.setattr(settings, "TRUSTED_PROXY_SECRET", "s3cret")
    req = _request({"X-Fairlens-Proxy-Secret": "s3cret", "X-Fairlens-Client-Ip": "198.51.100.4",
                    "X-Forwarded-For": "203.0.113.5"})
    assert client_ip(req) == "198.51.100.4"

    spoof = _request({"X-Fairlens-Proxy-Secret": "wrong", "X-Fairlens-Client-Ip": "198.51.100.4",
                      "X-Forwarded-For": "203.0.113.5"})
    assert client_ip(spoof) == "203.0.113.5"
