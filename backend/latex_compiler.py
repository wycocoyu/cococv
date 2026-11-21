"""
LaTeX 直接编译模块
使用 slager 原版样式编译用户上传的 LaTeX 文件
"""
import subprocess
import tempfile
import shutil
from pathlib import Path
from typing import Optional
from io import BytesIO

try:
    from .latex_utils import (
        resolve_xelatex_executable,
        subprocess_env_with_xelatex_bin,
        xelatex_install_hint,
    )
    from .latex_generator import _ensure_cjk_tounicode_cmaps
    from .services import pdf_guard
except ImportError:
    from latex_utils import (
        resolve_xelatex_executable,
        subprocess_env_with_xelatex_bin,
        xelatex_install_hint,
    )
    from latex_generator import _ensure_cjk_tounicode_cmaps
    from services import pdf_guard


def compile_latex_raw(latex_content: str, *, use_fmt: Optional[bool] = None) -> BytesIO:
    """
    直接编译 LaTeX 内容为 PDF
    使用 slager 原版样式（与 slager.link 完全一致）
    
    参数:
        latex_content: LaTeX 源代码字符串
        use_fmt: 是否尝试预编译 .fmt 加速（None 时读取环境变量）
    
    返回:
        PDF 文件的 BytesIO 对象
    """
    current_dir = Path(__file__).resolve().parent
    root_dir = current_dir.parent
    template_dir = root_dir / "latex-resume-template"

    if not template_dir.exists():
        raise RuntimeError(f"LaTeX 模板目录不存在: {template_dir}")

    xelatex_path = resolve_xelatex_executable()
    if not xelatex_path:
        raise RuntimeError(f"xelatex 命令未找到。{xelatex_install_hint()}")

    with pdf_guard.acquire_compile_slot_sync():
        temp_dir = tempfile.mkdtemp()
        try:
            template_files = [
                'resume.cls', 'fontawesome.sty', 'linespacing_fix.sty',
                'zh_CN-Adobefonts_external.sty', 'zh_CN-Adobefonts_internal.sty'
            ]
            for file_name in template_files:
                src_file = template_dir / file_name
                if src_file.exists():
                    shutil.copy2(src_file, Path(temp_dir) / file_name)

            fonts_dir = template_dir / 'fonts'
            if fonts_dir.exists():
                dest_fonts = Path(temp_dir) / 'fonts'
                try:
                    dest_fonts.symlink_to(fonts_dir.resolve(), target_is_directory=True)
                except (OSError, NotImplementedError):
                    shutil.copytree(fonts_dir, dest_fonts, dirs_exist_ok=True)

            tex_file = Path(temp_dir) / 'resume.tex'
            tex_file.write_text(latex_content, encoding='utf-8')
            _latex_env = subprocess_env_with_xelatex_bin(xelatex_path)

            fmt_enabled = pdf_guard.is_latex_fmt_enabled() if use_fmt is None else bool(use_fmt)
            if fmt_enabled:
                fmt_pdf = pdf_guard.try_compile_with_fmt(
                    latex_content=latex_content,
                    template_dir=template_dir,
                    temp_dir=Path(temp_dir),
                    xelatex_path=xelatex_path,
                    env=_latex_env,
                    runner=subprocess.run,
                    cmap_fixer=_ensure_cjk_tounicode_cmaps,
                )
                if fmt_pdf is not None:
                    pdf_io = BytesIO(fmt_pdf)
                    pdf_io.seek(0)
                    return pdf_io

            compile_cmd = [
                xelatex_path,
                '-interaction=nonstopmode',
                '-output-directory', temp_dir,
                str(tex_file)
            ]

            result = subprocess.run(
                compile_cmd,
                cwd=temp_dir,
                capture_output=True,
                text=True,
                encoding="utf-8",
                errors="replace",
                timeout=180,
                env=_latex_env,
            )

            if result.returncode != 0:
                error_lines = []
                compiler_output = result.stdout or result.stderr or ""
                for line in compiler_output.split('\n'):
                    if '!' in line or 'Error' in line or 'error' in line or 'Undefined' in line:
                        error_lines.append(line)
                if error_lines:
                    error_msg = '\n'.join(error_lines[:20])
                else:
                    error_msg = compiler_output[-1000:] if len(compiler_output) > 1000 else compiler_output
                print(f"[LaTeX 编译] 错误: {error_msg}")
                raise RuntimeError(f"LaTeX 编译失败: {error_msg}")

            pdf_file = Path(temp_dir) / 'resume.pdf'
            if not pdf_file.exists():
                raise RuntimeError("PDF 文件未生成")

            pdf_bytes = _ensure_cjk_tounicode_cmaps(pdf_file.read_bytes(), template_dir)
            print(f"[LaTeX 编译] 成功，PDF 大小: {len(pdf_bytes)} 字节")

            pdf_io = BytesIO(pdf_bytes)
            pdf_io.seek(0)
            return pdf_io

        finally:
            shutil.rmtree(temp_dir, ignore_errors=True)


# 高层与底层编译别名对齐
compile_latex = compile_latex_raw

