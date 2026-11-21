"""Tests for unlimited PDF download quota compatibility & disabled mock billing.

2026-07-17 身份统一：入参仍兼容 AppUser（BetterAuth 非数字字符串 id）；
Issue #84：移除 10 次 PDF 下载上限拦截与模拟充值路由，保留兼容响应结构。
"""

from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient
from starlette.requests import Request
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.database import Base
from backend.models import BetterAuthEntitlement
from backend.core.logger import setup_logging

setup_logging(is_production=False, log_level="ERROR", log_dir=None)

from backend.main import app as fastapi_app
from backend.middleware.auth import AppUser
from backend.routes import billing as billing_routes
from backend.routes import pdf as pdf_routes
from backend.models import RenderPDFRequest
from backend.services.pdf_download_quota import (
    assert_pdf_download_allowed,
    build_quota_payload,
    get_pdf_download_remaining,
    is_pdf_download_unlimited,
    record_successful_pdf_download,
)

BA_ID = "jD8mNxK4tQw9RbY2eZ7cV5uH1aS6fG3p"  # 32 位非数字 BetterAuth id


def _set_count(session, value: int) -> None:
    session.query(BetterAuthEntitlement).filter(
        BetterAuthEntitlement.better_auth_user_id == BA_ID
    ).update({"pdf_download_count": value})
    session.commit()


@pytest.fixture()
def db_session():
    engine = create_engine("sqlite:///:memory:")
    Base.metadata.create_all(engine)
    Session = sessionmaker(bind=engine)
    session = Session()
    session.add(
        BetterAuthEntitlement(
            better_auth_user_id=BA_ID,
            email="tester@example.com",
            name="tester",
            role="user",
            pdf_download_count=0,
        )
    )
    session.commit()
    user = AppUser(
        id=BA_ID,
        email="tester@example.com",
        name="tester",
        role="user",
        pdf_download_count=0,
    )
    try:
        yield session, user
    finally:
        session.close()


def test_regular_user_quota_payload_is_unlimited(db_session):
    _session, user = db_session
    assert is_pdf_download_unlimited(user) is True
    assert get_pdf_download_remaining(user) is None

    payload = build_quota_payload(user)
    assert payload == {
        "limit": None,
        "used": 0,
        "remaining": None,
        "unlimited": True,
    }


def test_admin_user_unlimited():
    admin = SimpleNamespace(role="admin", pdf_download_count=99)
    payload = build_quota_payload(admin)
    assert payload == {
        "limit": None,
        "used": 99,
        "remaining": None,
        "unlimited": True,
    }
    assert_pdf_download_allowed(admin)


def test_high_download_count_is_never_blocked_and_record_is_noop(db_session):
    session, user = db_session
    _set_count(session, 999)
    user.pdf_download_count = 999

    assert_pdf_download_allowed(user)
    record_successful_pdf_download(user, session)

    assert user.pdf_download_count == 999
    assert get_pdf_download_remaining(user) is None
    stored = (
        session.query(BetterAuthEntitlement.pdf_download_count)
        .filter(BetterAuthEntitlement.better_auth_user_id == BA_ID)
        .scalar()
    )
    assert stored == 999


@pytest.mark.anyio
async def test_pdf_quota_and_record_routes_return_unlimited_payload(db_session):
    session, user = db_session
    _set_count(session, 25)
    user.pdf_download_count = 25

    quota_resp = await pdf_routes.get_pdf_download_quota(current_user=user)
    assert quota_resp == {
        "limit": None,
        "used": 25,
        "remaining": None,
        "unlimited": True,
    }

    record_resp = await pdf_routes.record_pdf_download(current_user=user, db=session)
    assert record_resp == {
        "limit": None,
        "used": 25,
        "remaining": None,
        "unlimited": True,
    }


@pytest.mark.anyio
async def test_render_pdf_succeeds_without_quota_gating(db_session, monkeypatch):
    session, user = db_session
    _set_count(session, 999)
    user.pdf_download_count = 999

    monkeypatch.setattr(pdf_routes, "_prepare_latex_content", lambda *_args, **_kwargs: "latex")
    monkeypatch.setattr(pdf_routes, "_compile_pdf_bytes", lambda *_args, **_kwargs: b"%PDF-1.4\n")

    request = Request(
        {
            "type": "http",
            "method": "POST",
            "path": "/api/pdf/render",
            "headers": [],
            "client": ("127.0.0.1", 12345),
            "server": ("testserver", 80),
            "scheme": "http",
        }
    )
    body = RenderPDFRequest(resume={"name": "Tester"}, section_order=[])

    response = await pdf_routes.render_pdf(body, request, user, session)

    assert response.status_code == 200
    assert response.headers["X-PDF-Download-Remaining"] == "-1"
    stored = (
        session.query(BetterAuthEntitlement.pdf_download_count)
        .filter(BetterAuthEntitlement.better_auth_user_id == BA_ID)
        .scalar()
    )
    assert stored == 999


def test_mock_billing_router_is_disabled_and_unmounted():
    assert not any(
        getattr(route, "path", "").endswith("/mock-checkout")
        for route in billing_routes.router.routes
    )
    client = TestClient(fastapi_app)
    resp = client.post("/api/billing/mock-checkout", json={"package": "starter"})
    assert resp.status_code == 404
