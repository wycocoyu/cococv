"""PDF 下载配额兼容模块：已取消下载次数限制，所有用户均为无限次下载。

保留现有函数签名与返回结构以维持 /api/pdf/quota 与 /api/pdf/downloads/record
接口兼容，同时保持 better_auth_entitlements.pdf_download_count 数据库列不变
（零迁移兼容）。
"""

from __future__ import annotations

from typing import TYPE_CHECKING, Any, Dict, Optional

from sqlalchemy.orm import Session

if TYPE_CHECKING:
    from backend.middleware.auth import AppUser


def is_pdf_download_unlimited(_user: "AppUser") -> bool:
    return True


def get_pdf_download_count(user: "AppUser") -> int:
    return int(getattr(user, "pdf_download_count", 0) or 0)


def get_pdf_download_remaining(_user: "AppUser") -> Optional[int]:
    return None


def build_quota_payload(user: "AppUser") -> Dict[str, Any]:
    return {
        "limit": None,
        "used": get_pdf_download_count(user),
        "remaining": None,
        "unlimited": True,
    }


def assert_pdf_download_allowed(_user: "AppUser") -> None:
    """兼容性空操作：已全面放开 PDF 下载限制。"""
    return None


def record_successful_pdf_download(_user: "AppUser", _db: Session) -> None:
    """兼容性空操作：不再阻断或写入 PDF 下载计数。"""
    return None
