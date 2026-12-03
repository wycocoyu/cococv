"""
Billing routes (disabled).

Mock checkout and credit billing endpoints have been disabled and unmounted
from the FastAPI app. An empty router is retained for package import compatibility.
"""
from fastapi import APIRouter

router = APIRouter(prefix="/api/billing", tags=["Billing"])
