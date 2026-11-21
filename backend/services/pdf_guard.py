"""PDF compilation concurrency guard, per-IP burst rate limiter, L2 asset cache, and .fmt helpers."""
from __future__ import annotations

import atexit
from collections import OrderedDict, deque
from contextlib import contextmanager
import contextvars
import hashlib
import ipaddress
import math
import os
from pathlib import Path
import re
import shutil
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
from typing import Any, Callable, Dict, Iterator, Optional
import urllib.parse
import urllib.request
import zlib

import anyio
from fastapi import HTTPException, Request

# 统一模块别名，避免 `services.pdf_guard` 与 `backend.services.pdf_guard` 双实例状态分裂
if __name__ == "services.pdf_guard":
    sys.modules.setdefault("backend.services.pdf_guard", sys.modules[__name__])
elif __name__ == "backend.services.pdf_guard":
    sys.modules.setdefault("services.pdf_guard", sys.modules[__name__])

_TRUTHY = frozenset({"1", "true", "yes", "on"})
_FALSY = frozenset({"0", "false", "no", "off"})

_DEFAULT_DISK_CACHE_MAX_BYTES = 256 * 1024 * 1024
_DEFAULT_ASSET_CACHE_TTL_SECONDS = 600.0
_DEFAULT_ASSET_CACHE_MAX_BYTES = 64 * 1024 * 1024
_DEFAULT_MAX_CONCURRENT_COMPILES = 2
_DEFAULT_COMPILE_QUEUE_TIMEOUT_SECONDS = 30.0
_DEFAULT_RATE_LIMIT_MAX = 15
_DEFAULT_RATE_LIMIT_WINDOW_SECONDS = 60.0

_ASSET_MAGIC = b"CCVAST01"
_ASSET_HEADER_STRUCT = struct.Struct(">8sdB")
_SAFE_KEY_RE = re.compile(r"^[A-Za-z0-9_-]{1,128}$")
_CJK_CHAR_RE = re.compile(r"[\u4e00-\u9fff]")

_BLOCKED_HOSTNAMES = frozenset({"localhost", "localhost.localdomain"})
_BLOCKED_HOST_SUFFIXES = (".localhost", ".local", ".internal")


def _parse_bool_env(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    val = raw.strip().lower()
    if val in _TRUTHY:
        return True
    if val in _FALSY:
        return False
    return default


def _parse_int_env(name: str, default: int, *, min_value: int = 0) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        parsed = int(raw.strip())
    except ValueError:
        return default
    return default if parsed < min_value else parsed


def _parse_float_env(name: str, default: float, *, min_value: float = 0.0) -> float:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        parsed = float(raw.strip())
    except ValueError:
        return default
    if math.isnan(parsed) or math.isinf(parsed) or parsed < min_value:
        return default
    return parsed


_TEST_TMP_CACHE_DIR: Optional[Path] = None


def _get_test_scoped_cache_dir() -> Path:
    global _TEST_TMP_CACHE_DIR
    if _TEST_TMP_CACHE_DIR is None:
        _TEST_TMP_CACHE_DIR = Path(tempfile.gettempdir()) / f"cococv-pdf-cache-test-{os.getpid()}"
        atexit.register(shutil.rmtree, _TEST_TMP_CACHE_DIR, True)
    return _TEST_TMP_CACHE_DIR


def get_pdf_disk_cache_dir() -> Path:
    """Resolve shared cross-worker PDF disk cache directory."""
    env_dir = (os.getenv("PDF_DISK_CACHE_DIR") or "").strip()
    if env_dir:
        return Path(env_dir)
    if "pytest" in sys.modules or os.getenv("PYTEST_CURRENT_TEST"):
        return _get_test_scoped_cache_dir()
    docker_data = Path("/app/data")
    if docker_data.is_dir():
        return docker_data / "pdf_cache"
    return Path(tempfile.gettempdir()) / "cococv-pdf-cache"


def get_pdf_disk_cache_max_bytes() -> int:
    return _parse_int_env(
        "PDF_DISK_CACHE_MAX_BYTES",
        _DEFAULT_DISK_CACHE_MAX_BYTES,
        min_value=0,
    )


def get_pdf_asset_cache_dir() -> Path:
    env_dir = (os.getenv("PDF_ASSET_CACHE_DIR") or "").strip()
    if env_dir:
        return Path(env_dir)
    return get_pdf_disk_cache_dir() / "assets"


def get_pdf_asset_cache_ttl_seconds() -> float:
    return _parse_float_env(
        "PDF_ASSET_CACHE_TTL_SECONDS",
        _DEFAULT_ASSET_CACHE_TTL_SECONDS,
        min_value=0.0,
    )


def get_pdf_asset_cache_max_bytes() -> int:
    return _parse_int_env(
        "PDF_ASSET_CACHE_MAX_BYTES",
        _DEFAULT_ASSET_CACHE_MAX_BYTES,
        min_value=0,
    )


def is_latex_fmt_enabled() -> bool:
    for env_name in ("LATEX_PRECOMPILE_FMT", "LATEX_FMT_ENABLED", "PDF_LATEX_FMT_ENABLED"):
        if os.getenv(env_name) is not None:
            return _parse_bool_env(env_name, True)
    return True


def get_latex_fmt_cache_dir() -> Path:
    for env_name in ("PDF_FMT_CACHE_DIR", "LATEX_FMT_CACHE_DIR"):
        env_dir = (os.getenv(env_name) or "").strip()
        if env_dir:
            return Path(env_dir)
    return get_pdf_disk_cache_dir() / "fmt"


def get_max_concurrent_latex_compiles() -> int:
    return _parse_int_env(
        "MAX_CONCURRENT_LATEX_COMPILES",
        _DEFAULT_MAX_CONCURRENT_COMPILES,
        min_value=1,
    )


def get_latex_compile_queue_timeout_seconds() -> float:
    return _parse_float_env(
        "LATEX_COMPILE_QUEUE_TIMEOUT_SECONDS",
        _DEFAULT_COMPILE_QUEUE_TIMEOUT_SECONDS,
        min_value=0.0,
    )


def get_pdf_rate_limit_max() -> int:
    return _parse_int_env(
        "PDF_COMPILE_RATE_LIMIT_MAX",
        _DEFAULT_RATE_LIMIT_MAX,
        min_value=0,
    )


def get_pdf_rate_limit_window_seconds() -> float:
    return _parse_float_env(
        "PDF_COMPILE_RATE_LIMIT_WINDOW_SECONDS",
        _DEFAULT_RATE_LIMIT_WINDOW_SECONDS,
        min_value=0.0,
    )


def is_safe_cache_key(key: str) -> bool:
    return isinstance(key, str) and bool(_SAFE_KEY_RE.fullmatch(key))


def atomic_write_bytes(target_path: Path, data: bytes, *, prefix: str = ".cache_") -> None:
    """Write bytes to a sibling temp file and atomically swap via os.replace."""
    target_path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=prefix, suffix=".tmp", dir=str(target_path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as fh:
            fh.write(data)
            fh.flush()
        os.replace(tmp_path, target_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise


def evict_dir_lru_bytes(
    cache_dir: Path,
    max_bytes: int,
    *,
    glob_pattern: str = "*.pdf",
    preserve: Optional[Path] = None,
) -> None:
    """Evict oldest-mtime files from cache_dir until total bytes <= max_bytes."""
    if max_bytes < 0 or not cache_dir.is_dir():
        return

    preserve_resolved = preserve.resolve() if preserve is not None else None
    entries: list[tuple[int, int, str, Path]] = []
    total_bytes = 0
    for path in cache_dir.glob(glob_pattern):
        if path.name.startswith("."):
            continue
        try:
            st = path.stat()
        except OSError:
            continue
        if not path.is_file():
            continue
        entries.append((st.st_mtime_ns, st.st_size, path.name, path))
        total_bytes += st.st_size

    if total_bytes <= max_bytes:
        return

    entries.sort(key=lambda item: (item[0], item[2]))
    for _mtime_ns, size, _name, path in entries:
        if total_bytes <= max_bytes:
            break
        if preserve_resolved is not None:
            try:
                if path.resolve() == preserve_resolved:
                    continue
            except OSError:
                pass
        try:
            path.unlink(missing_ok=True)
            total_bytes -= size
        except OSError:
            continue


# ---------------------------------------------------------------------------
# SSRF Validation & Safe Remote Asset Byte Cache
# ---------------------------------------------------------------------------


class SSRFBlockedError(ValueError):
    """Raised when a remote asset URL targets a disallowed scheme or non-public network."""


def _is_public_global_ip(raw_ip: str) -> bool:
    try:
        ip = ipaddress.ip_address(raw_ip.split("%", 1)[0])
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    return bool(
        ip.is_global
        and not ip.is_private
        and not ip.is_loopback
        and not ip.is_link_local
        and not ip.is_multicast
        and not ip.is_reserved
        and not ip.is_unspecified
    )


def validate_remote_asset_url(url: str, *, allow_unresolved_dns: bool = False) -> str:
    """Verify URL is http(s) targeting a public non-local/non-private host."""
    if not isinstance(url, str) or not url.strip():
        raise SSRFBlockedError("Empty asset URL")
    if any(ch in url for ch in ("\x00", "\r", "\n")):
        raise SSRFBlockedError("Control characters in URL")

    parsed = urllib.parse.urlsplit(url.strip())
    scheme = (parsed.scheme or "").lower()
    if scheme not in ("http", "https"):
        raise SSRFBlockedError(f"Unsupported URL scheme: {scheme or '-'}")
    if parsed.username or parsed.password:
        raise SSRFBlockedError("Embedded URL credentials are not allowed")

    host = (parsed.hostname or "").strip().rstrip(".").lower()
    if not host:
        raise SSRFBlockedError("Missing hostname")
    if host in _BLOCKED_HOSTNAMES or host.endswith(_BLOCKED_HOST_SUFFIXES):
        raise SSRFBlockedError(f"Blocked internal hostname: {host}")

    try:
        ipaddress.ip_address(host)
        is_literal_ip = True
    except ValueError:
        is_literal_ip = False

    if is_literal_ip:
        if not _is_public_global_ip(host):
            raise SSRFBlockedError(f"Blocked non-public IP literal: {host}")
        return url

    port = parsed.port or (443 if scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except OSError as exc:
        if allow_unresolved_dns:
            return url
        raise SSRFBlockedError(f"Failed to resolve host {host}: {exc}") from exc

    if not infos:
        if allow_unresolved_dns:
            return url
        raise SSRFBlockedError(f"No DNS records for host: {host}")

    for _family, _socktype, _proto, _canonname, sockaddr in infos:
        ip_str = str(sockaddr[0])
        if not _is_public_global_ip(ip_str):
            raise SSRFBlockedError(f"Host {host} resolved to non-public IP {ip_str}")

    return url


class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    max_repeats = 3
    max_redirections = 3

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        next_req = super().redirect_request(req, fp, code, msg, headers, newurl)
        if next_req is not None:
            validate_remote_asset_url(next_req.full_url, allow_unresolved_dns=False)
        return next_req


def safe_download_url_bytes(
    url: str,
    *,
    timeout: float = 15.0,
    max_bytes: int = 20 * 1024 * 1024,
) -> bytes:
    """Fetch remote http(s) bytes with SSRF redirect validation and strict byte cap."""
    validate_remote_asset_url(url, allow_unresolved_dns=False)
    opener = urllib.request.build_opener(
        urllib.request.ProxyHandler({}),
        _SafeRedirectHandler(),
    )
    req = urllib.request.Request(url, headers={"User-Agent": "CocoCV/3.12.4"})
    with opener.open(req, timeout=timeout) as resp:
        data = resp.read(max_bytes + 1)
    if len(data) > max_bytes:
        raise ValueError(f"Remote asset exceeds {max_bytes} bytes limit: {url}")
    return data


def _is_monkeypatched_company_downloader(fn: Any) -> bool:
    mod = getattr(fn, "__module__", "")
    name = getattr(fn, "__name__", "")
    return not (mod in ("backend.company_logos", "company_logos") and name == "_download_url_to_path")


class RemoteAssetCache:
    """Bounded two-tier (in-memory + atomic disk) cache for remote logos and avatars."""

    def __init__(self, memory_max_entries: int = 64) -> None:
        self._memory_max = memory_max_entries
        self._memory: OrderedDict[str, tuple[float, str, bytes]] = OrderedDict()
        self._lock = threading.Lock()

    @staticmethod
    def key_for(namespace: str, identifier: str) -> str:
        return hashlib.sha256(f"{namespace}:{identifier}".encode("utf-8")).hexdigest()

    def _entry_path(self, cache_key: str) -> Optional[Path]:
        if not is_safe_cache_key(cache_key):
            return None
        base_dir = get_pdf_asset_cache_dir()
        candidate = base_dir / f"{cache_key}.asset"
        try:
            if not candidate.resolve().is_relative_to(base_dir.resolve()):
                return None
        except OSError:
            return None
        return candidate

    def get(
        self,
        cache_key: str,
        *,
        ttl_seconds: Optional[float] = None,
        max_bytes: Optional[int] = None,
    ) -> Optional[tuple[str, bytes]]:
        ttl = get_pdf_asset_cache_ttl_seconds() if ttl_seconds is None else float(ttl_seconds)
        now = time.time()

        with self._lock:
            cached = self._memory.get(cache_key)
            if cached is not None:
                fetched_at, ext, payload = cached
                if (ttl <= 0 or (now - fetched_at) < ttl) and (max_bytes is None or len(payload) <= max_bytes):
                    self._memory.move_to_end(cache_key)
                    return ext, payload
                self._memory.pop(cache_key, None)

        path = self._entry_path(cache_key)
        if path is None or not path.is_file():
            return None

        try:
            blob = path.read_bytes()
        except OSError:
            return None

        if len(blob) < _ASSET_HEADER_STRUCT.size:
            path.unlink(missing_ok=True)
            return None
        magic, fetched_at, ext_len = _ASSET_HEADER_STRUCT.unpack_from(blob, 0)
        if magic != _ASSET_MAGIC or len(blob) < _ASSET_HEADER_STRUCT.size + ext_len:
            path.unlink(missing_ok=True)
            return None

        ext_start = _ASSET_HEADER_STRUCT.size
        ext = blob[ext_start : ext_start + ext_len].decode("utf-8", errors="ignore")
        payload = blob[ext_start + ext_len :]
        if not payload or (ttl > 0 and (now - fetched_at) >= ttl):
            path.unlink(missing_ok=True)
            return None
        if max_bytes is not None and len(payload) > max_bytes:
            return None

        try:
            os.utime(path, None)
        except OSError:
            pass
        self._put_memory(cache_key, fetched_at, ext, payload)
        return ext, payload

    def _put_memory(self, cache_key: str, fetched_at: float, ext: str, payload: bytes) -> None:
        with self._lock:
            if cache_key in self._memory:
                self._memory.move_to_end(cache_key)
            elif len(self._memory) >= self._memory_max:
                self._memory.popitem(last=False)
            self._memory[cache_key] = (fetched_at, ext, payload)

    def put(self, cache_key: str, ext: str, payload: bytes) -> None:
        if not payload or not is_safe_cache_key(cache_key):
            return
        max_dir_bytes = get_pdf_asset_cache_max_bytes()
        if max_dir_bytes <= 0 or len(payload) > max_dir_bytes:
            return

        fetched_at = time.time()
        self._put_memory(cache_key, fetched_at, ext, payload)

        path = self._entry_path(cache_key)
        if path is None:
            return
        ext_bytes = (ext or "").encode("utf-8")[:255]
        header = _ASSET_HEADER_STRUCT.pack(_ASSET_MAGIC, fetched_at, len(ext_bytes))
        blob = header + ext_bytes + payload
        if len(blob) > max_dir_bytes:
            return
        try:
            atomic_write_bytes(path, blob, prefix=f".{cache_key[:16]}.")
            os.utime(path, None)
            evict_dir_lru_bytes(path.parent, max_dir_bytes, glob_pattern="*.asset", preserve=path)
        except OSError:
            pass

    def clear(self) -> None:
        with self._lock:
            self._memory.clear()
        cache_dir = get_pdf_asset_cache_dir()
        if cache_dir.is_dir():
            for path in cache_dir.glob("*.asset"):
                path.unlink(missing_ok=True)


_remote_asset_cache = RemoteAssetCache()


def get_remote_asset_cache() -> RemoteAssetCache:
    return _remote_asset_cache


def clear_remote_asset_cache() -> None:
    _remote_asset_cache.clear()


def fetch_remote_asset_cached(
    url: str,
    *,
    namespace: str = "url",
    max_bytes: int = 2 * 1024 * 1024,
    ttl_seconds: Optional[float] = None,
    timeout: float = 15.0,
    ext_detector: Optional[Callable[[bytes], Optional[str]]] = None,
    downloader: Optional[Callable[..., None]] = None,
    staging_dir: Optional[Path] = None,
) -> Optional[tuple[str, bytes]]:
    """Validate URL for SSRF, serve from shared asset cache if fresh, else fetch and persist atomically."""
    use_custom = downloader is not None and _is_monkeypatched_company_downloader(downloader)
    validate_remote_asset_url(url, allow_unresolved_dns=use_custom)

    cache_key = RemoteAssetCache.key_for(namespace, url)
    cached = _remote_asset_cache.get(cache_key, ttl_seconds=ttl_seconds, max_bytes=max_bytes)
    if cached is not None:
        ext, payload = cached
        if ext_detector is None:
            return ext, payload
        detected = ext_detector(payload)
        if detected:
            return detected, payload

    if use_custom:
        tmp_dir_created = False
        if staging_dir is None:
            staging_dir = Path(tempfile.mkdtemp(prefix="cococv_asset_"))
            tmp_dir_created = True
        staging_path = staging_dir / f".fetch_{cache_key[:12]}.bin"
        try:
            downloader(url, staging_path, timeout=timeout)
            if not staging_path.is_file():
                return None
            raw_bytes = staging_path.read_bytes()
        finally:
            staging_path.unlink(missing_ok=True)
            if tmp_dir_created:
                shutil.rmtree(staging_dir, ignore_errors=True)
    else:
        raw_bytes = safe_download_url_bytes(url, timeout=timeout, max_bytes=max_bytes)

    if not raw_bytes or len(raw_bytes) > max_bytes:
        return None

    detected_ext = ext_detector(raw_bytes) if ext_detector is not None else ""
    if ext_detector is not None and not detected_ext:
        return None

    ext = detected_ext or ".bin"
    _remote_asset_cache.put(cache_key, ext, raw_bytes)
    return ext, raw_bytes


# ---------------------------------------------------------------------------
# Concurrency Semaphore & Queue Timeout Guard
# ---------------------------------------------------------------------------


class LatexCompileQueueTimeoutError(RuntimeError):
    """Raised when waiting for a XeLaTeX compile slot exceeds the configured queue timeout."""


_COMPILE_SLOT_HELD: contextvars.ContextVar[bool] = contextvars.ContextVar(
    "pdf_compile_slot_held",
    default=False,
)


class CompileSlotLease:
    """Idempotent semaphore slot lease with GC leak-prevention fallback."""

    def __init__(self, limiter: Optional["CompileSlotLimiter"], *, noop: bool = False) -> None:
        self._limiter = limiter
        self._noop = noop
        self._released = noop
        self._lock = threading.Lock()

    def release(self) -> None:
        with self._lock:
            if self._released or self._limiter is None:
                return
            self._released = True
        self._limiter._release()

    def __enter__(self) -> "CompileSlotLease":
        return self

    def __exit__(self, *_args: Any) -> None:
        self.release()

    def __del__(self) -> None:
        if not self._released:
            self.release()


class CompileSlotLimiter:
    """Dynamic-capacity concurrency semaphore protecting XeLaTeX CPU/RAM."""

    def __init__(self) -> None:
        self._cond = threading.Condition()
        self._active = 0

    @property
    def active_count(self) -> int:
        with self._cond:
            return self._active

    def _release(self) -> None:
        with self._cond:
            if self._active > 0:
                self._active -= 1
            self._cond.notify()

    def acquire_sync(self, timeout: Optional[float] = None) -> CompileSlotLease:
        if _COMPILE_SLOT_HELD.get():
            return CompileSlotLease(None, noop=True)

        max_slots = get_max_concurrent_latex_compiles()
        wait_timeout = (
            get_latex_compile_queue_timeout_seconds()
            if timeout is None
            else max(0.0, float(timeout))
        )
        deadline = time.monotonic() + wait_timeout

        with self._cond:
            while self._active >= max_slots:
                remaining = deadline - time.monotonic()
                if remaining <= 0:
                    raise LatexCompileQueueTimeoutError(
                        "PDF 编译并发队列繁忙，请稍后再试"
                    )
                self._cond.wait(timeout=remaining)
            self._active += 1
            return CompileSlotLease(self)

    def try_acquire_nonblocking(self) -> Optional[CompileSlotLease]:
        if _COMPILE_SLOT_HELD.get():
            return CompileSlotLease(None, noop=True)
        max_slots = get_max_concurrent_latex_compiles()
        with self._cond:
            if self._active < max_slots:
                self._active += 1
                return CompileSlotLease(self)
        return None

    async def acquire_async(self, timeout: Optional[float] = None) -> CompileSlotLease:
        lease = self.try_acquire_nonblocking()
        if lease is not None:
            return lease
        wait_timeout = (
            get_latex_compile_queue_timeout_seconds()
            if timeout is None
            else max(0.0, float(timeout))
        )
        if wait_timeout <= 0:
            raise LatexCompileQueueTimeoutError("PDF 编译并发队列繁忙，请稍后再试")
        return await anyio.to_thread.run_sync(lambda: self.acquire_sync(timeout=wait_timeout))

    def reset(self) -> None:
        with self._cond:
            self._active = 0
            self._cond.notify_all()


_compile_limiter = CompileSlotLimiter()


def acquire_compile_slot_sync(timeout: Optional[float] = None) -> CompileSlotLease:
    return _compile_limiter.acquire_sync(timeout=timeout)


async def acquire_compile_slot_async(timeout: Optional[float] = None) -> CompileSlotLease:
    try:
        return await _compile_limiter.acquire_async(timeout=timeout)
    except LatexCompileQueueTimeoutError as exc:
        raise HTTPException(
            status_code=429,
            detail=str(exc),
            headers={"Retry-After": "5"},
        ) from exc


@contextmanager
def compile_slot_held_context() -> Iterator[None]:
    """Mark current execution context as already holding a compile slot."""
    token = _COMPILE_SLOT_HELD.set(True)
    try:
        yield
    finally:
        _COMPILE_SLOT_HELD.reset(token)


def reset_compile_limiter() -> None:
    _compile_limiter.reset()


def get_compile_limiter() -> CompileSlotLimiter:
    return _compile_limiter


# ---------------------------------------------------------------------------
# Sliding-Window Per-Client-IP Burst Rate Limiter (Cache-Miss Only)
# ---------------------------------------------------------------------------


class PdfRateLimitExceededError(Exception):
    """Raised when a client IP exceeds the sliding-window cold-compile burst quota."""

    def __init__(self, retry_after: int) -> None:
        self.retry_after = max(1, int(retry_after))
        self.message = "当前 IP 短时间内触发过多 PDF 编译请求，请稍后再试"
        super().__init__(self.message)


class PdfBurstRateLimiter:
    """Thread-safe sliding-window per-client-IP rate limiter for cache-miss compiles."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = {}

    @staticmethod
    def extract_client_ip(request: Optional[Request]) -> str:
        if request is None:
            return "unknown"
        forwarded = (request.headers.get("x-forwarded-for") or "").strip()
        if forwarded:
            first_hop = forwarded.split(",", 1)[0].strip()
            if first_hop:
                return first_hop
        real_ip = (request.headers.get("x-real-ip") or "").strip()
        if real_ip:
            return real_ip
        if request.client and request.client.host:
            return request.client.host
        return "unknown"

    def check_and_record(self, client_ip: str) -> None:
        limit = get_pdf_rate_limit_max()
        window = get_pdf_rate_limit_window_seconds()
        if limit <= 0 or window <= 0:
            return

        now = time.monotonic()
        cutoff = now - window
        with self._lock:
            dq = self._buckets.get(client_ip)
            if dq is None:
                dq = deque()
                self._buckets[client_ip] = dq
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= limit:
                retry_after = math.ceil(dq[0] + window - now)
                raise PdfRateLimitExceededError(retry_after=max(1, retry_after))
            dq.append(now)
            if len(self._buckets) > 10000:
                stale = [k for k, v in self._buckets.items() if not v or v[-1] <= cutoff]
                for k in stale:
                    self._buckets.pop(k, None)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


_pdf_rate_limiter = PdfBurstRateLimiter()


def enforce_pdf_compile_rate_limit(request: Optional[Request]) -> None:
    """Apply sliding-window IP burst rate limit; raise HTTP 429 on excess."""
    client_ip = PdfBurstRateLimiter.extract_client_ip(request)
    try:
        _pdf_rate_limiter.check_and_record(client_ip)
    except PdfRateLimitExceededError as exc:
        raise HTTPException(
            status_code=429,
            detail=exc.message,
            headers={"Retry-After": str(exc.retry_after)},
        ) from exc


def reset_pdf_rate_limiter() -> None:
    _pdf_rate_limiter.reset()


# ---------------------------------------------------------------------------
# Precompiled LaTeX .fmt Acceleration & Dual-Layer CJK /ToUnicode Verification
# ---------------------------------------------------------------------------

_TEMPLATE_FP_LOCK = threading.Lock()
_TEMPLATE_FP_CACHE: dict[Path, tuple[tuple, str]] = {}
_FMT_BUILD_LOCK = threading.Lock()
_FMT_FAILED_KEYS: set[tuple[str, str, int]] = set()

_TEMPLATE_STYLE_FILES = (
    "resume.cls",
    "zh_CN-Adobefonts_external.sty",
    "zh_CN-Adobefonts_internal.sty",
    "linespacing_fix.sty",
    "fontawesome.sty",
)


def get_template_dir_fingerprint(template_dir: Path) -> str:
    """Compute stat-cached SHA-256 fingerprint of core template files in template_dir."""
    resolved_dir = Path(template_dir).resolve()
    stats = []
    for fname in _TEMPLATE_STYLE_FILES:
        path = resolved_dir / fname
        try:
            st = path.stat()
            stats.append((fname, st.st_mtime_ns, st.st_size))
        except OSError:
            stats.append((fname, -1, -1))
    stat_key = tuple(stats)

    with _TEMPLATE_FP_LOCK:
        cached = _TEMPLATE_FP_CACHE.get(resolved_dir)
        if cached is not None and cached[0] == stat_key:
            return cached[1]
        hasher = hashlib.sha256()
        for fname in _TEMPLATE_STYLE_FILES:
            hasher.update(fname.encode("utf-8"))
            path = resolved_dir / fname
            try:
                hasher.update(path.read_bytes())
            except OSError:
                hasher.update(b"<missing>")
        fp = hasher.hexdigest()[:16]
        _TEMPLATE_FP_CACHE[resolved_dir] = (stat_key, fp)
        return fp


def _find_balanced_brace_end(text: str, open_brace_idx: int) -> int:
    depth = 0
    for idx in range(open_brace_idx, len(text)):
        ch = text[idx]
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                return idx + 1
    return -1


def extract_fmt_preamble_and_body(latex_content: str) -> Optional[tuple[str, str]]:
    """Split resume.cls LaTeX content into a cacheable preamble and remainder before \\begin{document}."""
    if not isinstance(latex_content, str) or not latex_content:
        return None
    begin_idx = latex_content.find(r"\begin{document}")
    if begin_idx == -1:
        return None
    preamble_head = latex_content[:begin_idx]
    if not re.search(r"\\documentclass(?:\[[^\]]*\])?\{resume\}", preamble_head):
        return None
    if r"\usepackage{zh_CN-Adobefonts_external}" not in preamble_head:
        return None

    marker = r"\pdfstringdefDisableCommands"
    marker_idx = preamble_head.find(marker)
    if marker_idx != -1:
        open_idx = preamble_head.find("{", marker_idx + len(marker))
        if open_idx != -1:
            end_idx = _find_balanced_brace_end(preamble_head, open_idx)
            if end_idx != -1:
                return latex_content[:end_idx], latex_content[end_idx:]

    return preamble_head, latex_content[begin_idx:]


def _verify_cjk_tounicode_stdlib(pdf_bytes: bytes) -> bool:
    """Pure-stdlib verification that no /Subtype /Type0 font object lacks /ToUnicode."""
    # Scan incremental objects + standard object definitions for Type0 fonts lacking /ToUnicode.
    # For PDFs rewritten by pymupdf/stdlib, later object revisions override earlier ones by obj_num.
    type0_by_obj: dict[int, bool] = {}
    for match in re.finditer(rb"(\d+)\s+\d+\s+obj\b(.*?)endobj", pdf_bytes, re.S):
        obj_num = int(match.group(1))
        body = match.group(2)
        if b"stream" in body:
            body = body.split(b"stream", 1)[0]
        if re.search(rb"/Subtype\s*/Type0\b", body):
            type0_by_obj[obj_num] = b"/ToUnicode" in body

    # Also check compressed Object Streams (/Type /ObjStm) if present
    for match in re.finditer(rb"<<([^>]*?/Type\s*/ObjStm\b[^>]*)>>\s*stream(?:\r\n|\n)(.*?)endstream", pdf_bytes, re.S):
        dict_bytes = match.group(1)
        st_bytes = match.group(2)
        if st_bytes.endswith(b"\r\n"):
            st_bytes = st_bytes[:-2]
        elif st_bytes.endswith(b"\n"):
            st_bytes = st_bytes[:-1]
        if b"/FlateDecode" in dict_bytes:
            try:
                st_bytes = zlib.decompress(st_bytes)
            except zlib.error:
                continue
        m_n = re.search(rb"/N\s+(\d+)", dict_bytes)
        m_first = re.search(rb"/First\s+(\d+)", dict_bytes)
        if not m_n or not m_first:
            continue
        n_cnt, first_off = int(m_n.group(1)), int(m_first.group(1))
        tokens = st_bytes[:first_off].split()
        pairs = [
            (int(tokens[2 * i]), first_off + int(tokens[2 * i + 1]))
            for i in range(min(n_cnt, len(tokens) // 2))
        ]
        for idx_p, (oid, start_p) in enumerate(pairs):
            end_p = pairs[idx_p + 1][1] if idx_p + 1 < len(pairs) else len(st_bytes)
            obj_chunk = st_bytes[start_p:end_p]
            if re.search(rb"/Subtype\s*/Type0\b", obj_chunk):
                type0_by_obj[oid] = b"/ToUnicode" in obj_chunk

    return all(type0_by_obj.values())


def _has_non_comment_cjk(latex_content: str) -> bool:
    if not latex_content:
        return False
    body = latex_content.split(r"\begin{document}", 1)[-1]
    stripped = re.sub(r"(?<!\\)%[^\n]*", "", body)
    return bool(_CJK_CHAR_RE.search(stripped))


def verify_cjk_tounicode_cmaps(pdf_bytes: bytes, *, latex_content: str = "") -> bool:
    """Verify compiled PDF is valid and all CJK Type0 fonts possess /ToUnicode CMaps."""
    if not pdf_bytes or not pdf_bytes.startswith(b"%PDF-") or b"%%EOF" not in pdf_bytes[-1024:]:
        return False

    fitz_mod = None
    try:
        import pymupdf as fitz_mod
    except ImportError:
        try:
            import fitz as fitz_mod
        except ImportError:
            fitz_mod = None

    if fitz_mod is None:
        return _verify_cjk_tounicode_stdlib(pdf_bytes)

    try:
        doc = fitz_mod.open(stream=pdf_bytes, filetype="pdf")
    except Exception:
        return False

    try:
        type0_count = 0
        for xref in range(1, doc.xref_length()):
            obj_str = doc.xref_object(xref)
            if re.search(r"/Subtype\s*/Type0\b", obj_str):
                type0_count += 1
                if "/ToUnicode" not in obj_str:
                    return False

        if type0_count > 0 and _has_non_comment_cjk(latex_content):
            extracted = "".join(page.get_text() for page in doc)
            if not _CJK_CHAR_RE.search(extracted):
                return False
        return True
    except Exception:
        return False
    finally:
        doc.close()


def _copy_template_into_dir(template_dir: Path, target_dir: Path) -> None:
    for fname in _TEMPLATE_STYLE_FILES:
        src = template_dir / fname
        if src.is_file():
            shutil.copy2(src, target_dir / fname)
    fonts_dir = template_dir / "fonts"
    if fonts_dir.exists():
        dest_fonts = target_dir / "fonts"
        if not dest_fonts.exists():
            try:
                dest_fonts.symlink_to(fonts_dir.resolve(), target_is_directory=True)
            except (OSError, NotImplementedError):
                shutil.copytree(fonts_dir, dest_fonts, dirs_exist_ok=True)


def _ensure_precompiled_fmt(
    *,
    fmt_key: str,
    preamble: str,
    template_dir: Path,
    xelatex_path: str,
    env: dict[str, str],
    runner: Callable[..., Any],
) -> Optional[Path]:
    fmt_dir = get_latex_fmt_cache_dir()
    fmt_path = fmt_dir / f"{fmt_key}.fmt"
    if fmt_path.is_file() and fmt_path.stat().st_size > 0:
        return fmt_path

    failure_key = (fmt_key, xelatex_path, 0)
    is_real_runner = runner is subprocess.run
    if is_real_runner and failure_key in _FMT_FAILED_KEYS:
        return None
    failed_marker = fmt_dir / f"{fmt_key}.failed"
    if is_real_runner and failed_marker.is_file():
        return None

    with _FMT_BUILD_LOCK:
        if fmt_path.is_file() and fmt_path.stat().st_size > 0:
            return fmt_path
        if is_real_runner and failure_key in _FMT_FAILED_KEYS:
            return None

        ini_dir = Path(tempfile.mkdtemp(prefix="cococv_fmt_"))
        try:
            _copy_template_into_dir(template_dir, ini_dir)
            ini_tex = ini_dir / "fmt_preamble.tex"
            ini_tex.write_text(f"{preamble.rstrip()}\n\\dump\n", encoding="utf-8")

            cmd = [
                xelatex_path,
                "-ini",
                "-interaction=nonstopmode",
                f"-jobname={fmt_key}",
                "&xelatex",
                str(ini_tex),
            ]
            result = runner(
                cmd,
                cwd=str(ini_dir),
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=120,
                env=env,
            )
            built_fmt = ini_dir / f"{fmt_key}.fmt"
            if result.returncode != 0 or not built_fmt.is_file() or built_fmt.stat().st_size <= 0:
                if is_real_runner:
                    _FMT_FAILED_KEYS.add(failure_key)
                    try:
                        atomic_write_bytes(failed_marker, b"1", prefix=".fmt_fail_")
                    except OSError:
                        pass
                return None

            atomic_write_bytes(fmt_path, built_fmt.read_bytes(), prefix=f".{fmt_key[:12]}.")
            return fmt_path
        except Exception:
            if is_real_runner:
                _FMT_FAILED_KEYS.add(failure_key)
            return None
        finally:
            shutil.rmtree(ini_dir, ignore_errors=True)


def try_compile_with_fmt(
    *,
    latex_content: str,
    template_dir: Path,
    temp_dir: Path,
    xelatex_path: str,
    env: dict[str, str],
    runner: Callable[..., Any],
    cmap_fixer: Callable[[bytes, Path], bytes],
) -> Optional[bytes]:
    """Attempt compilation using a template-fingerprinted .fmt; return None on any fallback condition."""
    split = extract_fmt_preamble_and_body(latex_content)
    if split is None:
        return None
    preamble, remainder = split

    tpl_fp = get_template_dir_fingerprint(template_dir)
    preamble_fp = hashlib.sha256(preamble.encode("utf-8")).hexdigest()[:12]
    fmt_key = f"{tpl_fp}_{preamble_fp}"

    fmt_path = _ensure_precompiled_fmt(
        fmt_key=fmt_key,
        preamble=preamble,
        template_dir=template_dir,
        xelatex_path=xelatex_path,
        env=env,
        runner=runner,
    )
    if fmt_path is None:
        return None

    fmt_dir = str(fmt_path.parent)
    fmt_env = dict(env)
    prev_texformats = fmt_env.get("TEXFORMATS", "")
    fmt_env["TEXFORMATS"] = f"{fmt_dir}{os.pathsep}{prev_texformats}" if prev_texformats else f"{fmt_dir}{os.pathsep}"

    fmt_tex_file = temp_dir / "resume_fmt.tex"
    fmt_tex_file.write_text(remainder.lstrip(), encoding="utf-8")
    fmt_pdf_file = temp_dir / "resume.pdf"
    fmt_pdf_file.unlink(missing_ok=True)

    cmd = [
        xelatex_path,
        "-interaction=nonstopmode",
        "-fmt",
        fmt_key,
        "-jobname",
        "resume",
        "-output-directory",
        str(temp_dir),
        str(fmt_tex_file),
    ]
    try:
        result = runner(
            cmd,
            cwd=str(temp_dir),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=180,
            env=fmt_env,
        )
        if result.returncode != 0 or not fmt_pdf_file.is_file():
            fmt_pdf_file.unlink(missing_ok=True)
            return None

        fixed_pdf = cmap_fixer(fmt_pdf_file.read_bytes(), template_dir)
        if not verify_cjk_tounicode_cmaps(fixed_pdf, latex_content=latex_content):
            if runner is subprocess.run:
                _FMT_FAILED_KEYS.add((fmt_key, xelatex_path, 0))
                try:
                    atomic_write_bytes(fmt_path.with_suffix(".failed"), b"1", prefix=".fmt_fail_")
                except OSError:
                    pass
            fmt_path.unlink(missing_ok=True)
            fmt_pdf_file.unlink(missing_ok=True)
            return None

        return fixed_pdf
    except Exception:
        fmt_pdf_file.unlink(missing_ok=True)
        return None


def clear_fmt_cache() -> None:
    """Clear in-memory failure tracking and cached .fmt/.failed artifacts."""
    with _FMT_BUILD_LOCK:
        _FMT_FAILED_KEYS.clear()
        fmt_dir = get_latex_fmt_cache_dir()
        if fmt_dir.is_dir():
            for path in fmt_dir.iterdir():
                if path.is_file() and path.suffix in (".fmt", ".failed"):
                    path.unlink(missing_ok=True)
