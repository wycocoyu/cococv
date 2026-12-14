"""CLI `handoff` subcommand: opt-in short-lived Web share link for browser continuation & cloud LaTeX."""
from __future__ import annotations

from datetime import datetime, timezone
import json
import os
from pathlib import Path
import tempfile
from typing import Any

import httpx
import typer

from backend.cli.errors import CLIError, emit_json
from backend.cli.schema import load_and_validate_resume_file

DEFAULT_WEB_API_URL = "https://cococv.cn"
_HTTP_TIMEOUT = httpx.Timeout(connect=5.0, read=20.0, write=20.0, pool=5.0)
HANDOFF_STATE_VERSION = 1

# Test seam: optional custom transport (None in normal CLI execution -> real network with trust_env=False)
_custom_httpx_transport: httpx.BaseTransport | None = None


def normalize_share_api_url(api_url: str | None) -> str:
    """Normalize direct FastAPI or Next.js proxy base URL to the /api/resume/share endpoint."""
    raw = (api_url or os.getenv("RESUME_AGENT_API_URL") or DEFAULT_WEB_API_URL).strip().rstrip("/")
    if not (raw.startswith("http://") or raw.startswith("https://")):
        raise CLIError(
            f"Invalid API base URL '{raw}': must start with http:// or https://",
            code="invalid_api_url",
        )
    if raw.endswith("/api/resume/share"):
        return raw
    if raw.endswith("/api/fastapi/proxy/resume/share"):
        return raw
    if raw.endswith("/api/fastapi/proxy/api/resume/share"):
        return raw[: -len("/api/resume/share")] + "/resume/share"
    if raw.endswith("/api/fastapi/proxy"):
        return f"{raw}/resume/share"
    if raw.endswith("/api/resume"):
        return f"{raw}/share"
    if raw.endswith("/api"):
        return f"{raw}/resume/share"
    return f"{raw}/api/resume/share"


def handoff_state_path(file: Path) -> Path:
    """Local sidecar next to the resume JSON remembering the reusable share link."""
    return file.parent / f"{file.stem}.handoff.json"


def _read_handoff_state(path: Path) -> dict[str, Any] | None:
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


def _write_handoff_state(path: Path, state: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = (json.dumps(state, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    fd, tmp_name = tempfile.mkstemp(prefix=".handoff_", suffix=".tmp", dir=str(path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(payload)
            fh.flush()
        os.chmod(tmp_path, 0o600)
        os.replace(tmp_path, path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def _build_error_detail(resp: httpx.Response) -> str:
    detail = f"HTTP {resp.status_code}"
    try:
        err_payload = resp.json()
        if isinstance(err_payload, dict) and err_payload.get("detail"):
            detail = str(err_payload["detail"])
    except Exception:
        if resp.text.strip():
            detail = resp.text.strip()
    return detail


def register_handoff_command(app: typer.Typer, get_output_context: Any) -> None:
    @app.command("handoff")
    def handoff_cmd(
        ctx: typer.Context,
        file: Path = typer.Argument(..., help="Path to validated ResumeData JSON file."),
        api_url: str | None = typer.Option(
            None,
            "--api-url",
            help="Target CocoCV server base URL (defaults to RESUME_AGENT_API_URL or https://cococv.cn).",
        ),
        name: str | None = typer.Option(
            None,
            "--name",
            help="Display name for the temporary Web draft (defaults to basic.name or title).",
        ),
        ttl_minutes: int = typer.Option(
            60,
            "--ttl-minutes",
            min=1,
            max=10080,
            help="Expiration window in minutes for the temporary Web continuation link (default: 60).",
        ),
        share_id: str | None = typer.Option(
            None,
            "--share-id",
            help="Update this existing share in place instead of creating a new link (requires --write-token or matching sidecar state).",
        ),
        write_token: str | None = typer.Option(
            None,
            "--write-token",
            help="Creator-only token authorizing the in-place update of --share-id.",
        ),
        force_new: bool = typer.Option(
            False,
            "--new",
            help="Force creating a brand-new share link even when a reusable one is recorded beside the resume file.",
        ),
        json_output: bool = typer.Option(
            False,
            "--json",
            help="Emit a single machine-readable JSON object on stdout.",
        ),
    ) -> None:
        """Upload a validated local resume as a short-lived Web handoff draft (explicit opt-in).

        By default the first invocation creates a fresh link and records a sidecar state file
        beside the resume JSON; subsequent runs update the same share in place so the browser
        tab only needs a refresh. Pass --new to force a separate link.
        """
        json_mode, stdout_stream = get_output_context(ctx, json_output)

        raw_data, _, issues, io_or_syntax_err = load_and_validate_resume_file(file)
        if io_or_syntax_err and not issues:
            raise CLIError(
                io_or_syntax_err,
                code="file_error",
                extra={"command": "handoff", "file": str(file)},
            )
        if issues:
            raise CLIError(
                io_or_syntax_err or f"Validation failed with {len(issues)} error(s) in {file}",
                code="invalid_json" if io_or_syntax_err else "validation_failed",
                extra={
                    "command": "handoff",
                    "file": str(file),
                    "errors": [item.to_dict() for item in issues],
                },
            )

        assert raw_data is not None
        endpoint = normalize_share_api_url(api_url)
        basic_name = str((raw_data.get("basic") or {}).get("name") or "").strip()
        title_name = str(raw_data.get("title") or "").strip()
        resolved_name = (name.strip() if name is not None else "") or basic_name or title_name or "未命名简历"

        state_path = handoff_state_path(file)
        state = _read_handoff_state(state_path)

        resolved_share_id: str | None = None
        resolved_write_token: str | None = None
        if not force_new:
            if share_id is not None:
                resolved_share_id = share_id.strip() or None
                if resolved_share_id:
                    resolved_write_token = (write_token or "").strip() or None
                    if (
                        not resolved_write_token
                        and isinstance(state, dict)
                        and state.get("share_id") == resolved_share_id
                    ):
                        cached = state.get("write_token")
                        if isinstance(cached, str) and cached:
                            resolved_write_token = cached
                    if not resolved_write_token:
                        raise CLIError(
                            "In-place update requires --write-token (or matching sidecar state beside the resume file).",
                            code="missing_write_token",
                            extra={"command": "handoff", "file": str(file), "share_id": resolved_share_id},
                        )
                elif write_token:
                    raise CLIError(
                        "--write-token requires a non-empty --share-id.",
                        code="missing_share_id",
                        extra={"command": "handoff", "file": str(file)},
                    )
            elif write_token:
                raise CLIError(
                    "--write-token requires --share-id.",
                    code="missing_share_id",
                    extra={"command": "handoff", "file": str(file)},
                )
            elif isinstance(state, dict) and state.get("api_endpoint") == endpoint:
                cached_id = state.get("share_id")
                cached_token = state.get("write_token")
                if (
                    isinstance(cached_id, str)
                    and cached_id
                    and isinstance(cached_token, str)
                    and cached_token
                ):
                    resolved_share_id = cached_id
                    resolved_write_token = cached_token

        req_body: dict[str, Any] = {
            "resume_data": raw_data,
            "resume_name": resolved_name,
            "expire_minutes": ttl_minutes,
        }

        action = "create"
        recovered = False
        put_not_found = False
        resp: httpx.Response | None = None

        try:
            with httpx.Client(
                trust_env=False,
                timeout=_HTTP_TIMEOUT,
                transport=_custom_httpx_transport,
            ) as client:
                if resolved_share_id and resolved_write_token:
                    update_endpoint = f"{endpoint}/{resolved_share_id}"
                    resp = client.put(update_endpoint, json={**req_body, "write_token": resolved_write_token})
                    if resp.status_code == 404:
                        # Share already pruned server-side: transparently fall back to a fresh link.
                        put_not_found = True
                    elif resp.status_code == 403:
                        detail = _build_error_detail(resp)
                        raise CLIError(
                            f"HTTP 403: {detail} (pass --new to force creating a separate link)",
                            code="http_403",
                            extra={"command": "handoff", "status_code": 403, "detail": detail},
                        )
                if resp is None or put_not_found:
                    resp = client.post(endpoint, json=req_body)
        except httpx.RequestError as exc:
            raise CLIError(
                f"Network error contacting {endpoint}: {exc}",
                code="network_error",
                extra={"command": "handoff", "file": str(file)},
            ) from exc

        if put_not_found:
            action = "create"
            recovered = True
        elif resolved_share_id and resolved_write_token:
            action = "update"

        if resp.status_code >= 400:
            detail = _build_error_detail(resp)
            raise CLIError(
                f"HTTP {resp.status_code}: {detail}",
                code=f"http_{resp.status_code}",
                extra={"command": "handoff", "status_code": resp.status_code, "detail": detail},
            )

        try:
            body = resp.json()
        except ValueError as exc:
            raise CLIError(
                "Remote endpoint returned non-JSON content (check --api-url).",
                code="invalid_remote_payload",
                extra={"command": "handoff", "status_code": resp.status_code},
            ) from exc

        if not isinstance(body, dict) or not body.get("share_url"):
            raise CLIError(
                "Remote endpoint response is missing 'share_url'.",
                code="invalid_remote_payload",
                extra={"command": "handoff", "status_code": resp.status_code},
            )

        final_share_id = str(body.get("share_id") or resolved_share_id or "")
        if action == "create":
            new_token = body.get("write_token")
            final_write_token = new_token if isinstance(new_token, str) and new_token else None
        else:
            final_write_token = resolved_write_token

        if final_write_token:
            state_payload = {
                "version": HANDOFF_STATE_VERSION,
                "api_endpoint": endpoint,
                "share_id": final_share_id,
                "share_url": body.get("share_url"),
                "write_token": final_write_token,
                "updated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            }
            try:
                _write_handoff_state(state_path, state_payload)
            except OSError as exc:
                state_path = None  # type: ignore[assignment]
                stdout_stream.write(f"Warning: failed to persist handoff state file: {exc}\n")
        else:
            state_path = None  # type: ignore[assignment]

        if json_mode:
            payload: dict[str, Any] = {
                "ok": True,
                "command": "handoff",
                "action": action,
                "share_id": body.get("share_id"),
                "share_url": body.get("share_url"),
                "expires_at": body.get("expires_at"),
                "ttl_minutes": ttl_minutes,
            }
            if final_write_token:
                payload["write_token"] = final_write_token
            if state_path is not None:
                payload["state_file"] = str(state_path)
            if recovered:
                payload["recovered"] = True
            emit_json(payload, stream=stdout_stream)
        else:
            verb = "updated in place" if action == "update" else "created"
            if recovered:
                verb = "recreated (previous link expired server-side)"
            stdout_stream.write(
                f"Web handoff URL ({verb}, expires in {ttl_minutes} min): {body['share_url']}\n"
                "Open it in your browser to continue editing or log in to compile LaTeX PDF / save to cloud.\n"
                "Run `handoff` again after edits to refresh the SAME link in place; pass --new for a separate link.\n"
            )
            stdout_stream.flush()
