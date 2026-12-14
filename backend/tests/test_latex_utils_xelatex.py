from pathlib import Path

import pytest

from backend import latex_utils


def test_resolve_xelatex_honors_explicit_environment_path(monkeypatch, tmp_path: Path):
    executable = tmp_path / "xelatex.exe"
    executable.write_bytes(b"")
    monkeypatch.setenv("XELATEX_PATH", str(executable))

    assert latex_utils.resolve_xelatex_executable() == str(executable.resolve())


@pytest.mark.parametrize(
    "relative",
    [
        Path("Library/TinyTeX/bin/universal-darwin/xelatex"),
        Path(".local/bin/xelatex"),
    ],
)
def test_resolve_xelatex_finds_native_macos_tinytex_without_path(
    monkeypatch, tmp_path: Path, relative: Path
):
    system_candidates = {
        Path("/Library/TeX/texbin/xelatex"),
        Path("/usr/local/texlive/bin/universal-apple/xelatex"),
        Path("/usr/local/texlive/bin/x86_64-darwin/xelatex"),
    }
    real_exists = Path.exists
    monkeypatch.setattr(
        Path,
        "exists",
        lambda self: False if self in system_candidates else real_exists(self),
    )
    monkeypatch.setattr(Path, "home", classmethod(lambda cls: tmp_path))
    monkeypatch.delenv("XELATEX_PATH", raising=False)
    monkeypatch.delenv("LATEX_XELATEX_PATH", raising=False)
    monkeypatch.setattr(latex_utils.shutil, "which", lambda _name: None)
    monkeypatch.setattr(latex_utils.os, "name", "posix")

    executable = tmp_path / relative
    executable.parent.mkdir(parents=True, exist_ok=True)
    executable.write_bytes(b"")

    assert latex_utils.resolve_xelatex_executable() == str(executable)


def test_xelatex_install_hint_is_windows_specific(monkeypatch):
    monkeypatch.setattr(latex_utils.os, "name", "nt")

    hint = latex_utils.xelatex_install_hint()

    assert "MiKTeX" in hint
    assert "winget install" in hint
    assert "brew install" not in hint
