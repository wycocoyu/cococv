"""
Safe LaTeX formatting, font preset, accent color, and per-module override helpers.

Strictly constrains fonts to Adobe OTF assets bundled under
``latex-resume-template/fonts/zh_CN-Adobe/`` and strictly validates colors/sizes
to prevent LaTeX injection and preserve CJK /ToUnicode extraction compatibility.
"""
from html import escape as html_escape
import re
from typing import Any, Dict, List, Optional


_HEX_COLOR_RE = re.compile(r"^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$")

_NAMED_COLORS: Dict[str, str] = {
    "black": "151515",
    "blue": "1D4ED8",
    "green": "15803D",
    "orange": "EA580C",
    "red": "DC2626",
}

_BUILDER_ACCENT_HEX: Dict[str, str] = {
    "black": "151515",
    "blue": "1D4ED8",
    "green": "15803D",
    "orange": "EA580C",
    "red": "DC2626",
}

_VALID_STYLE_PRESETS = ("classic", "modern", "minimal", "academic")
_VALID_MODULE_STYLES = ("default", "card", "timeline", "minimal", "compact")

# Only fonts verified to exist on disk in latex-resume-template/fonts/zh_CN-Adobe/
_BUNDLED_CJK_FONTS: Dict[str, str] = {
    "song": "AdobeSongStd-Light.otf",
    "sans": "AdobeHeitiStd-Regular.otf",
    "kai": "AdobeKaitiStd-Regular.otf",
}

_CJK_FAMILY_COMMANDS: Dict[str, str] = {
    "song": r"\songti",
    "sans": r"\heiti",
    "kai": r"\kaishu",
}

_SECTION_STYLE_ALIASES: Dict[str, List[str]] = {
    "internships": ["internships", "experience"],
    "experience": ["experience", "internships"],
    "workExperience": ["workExperience", "fullTimeExperience", "experience"],
    "work_experience": ["workExperience", "work_experience", "fullTimeExperience", "experience"],
    "projects": ["projects", "personalProjects"],
    "openSource": ["openSource", "opensource", "open_source"],
    "opensource": ["openSource", "opensource", "open_source"],
    "open_source": ["openSource", "opensource", "open_source"],
    "summary": ["selfEvaluation", "summary"],
    "selfEvaluation": ["selfEvaluation", "summary"],
}


def normalize_hex_color(value: Any) -> Optional[str]:
    """Validate hex or named accent color and return uppercase 6-char RRGGBB without '#'."""
    if not isinstance(value, str):
        return None
    trimmed = value.strip()
    if not trimmed:
        return None
    named = _NAMED_COLORS.get(trimmed.lower())
    if named:
        return named
    if not _HEX_COLOR_RE.match(trimmed):
        return None
    raw = trimmed[1:]
    if len(raw) == 3:
        raw = "".join(ch * 2 for ch in raw)
    return raw.upper()


def _safe_px(value: Any, min_px: float, max_px: float) -> Optional[float]:
    if isinstance(value, bool):
        return None
    try:
        num = float(value)
    except (TypeError, ValueError):
        return None
    if num < min_px or num > max_px:
        return None
    return num


def _px_to_pt(px: float) -> float:
    return round(px * 0.75, 2)


def _map_font_key(raw: Any) -> str:
    if not isinstance(raw, str):
        return "classic"
    lowered = raw.strip().lower()
    if not lowered or lowered in ("classic", "default", "inherit"):
        return "classic"
    if lowered in ("sans", "sans-serif") or any(k in lowered for k in ("heiti", "pingfang", "yahei", "helvetica", "arial")):
        return "sans"
    if lowered in ("kai", "kaishu") or "kai" in lowered:
        return "kai"
    if lowered in ("song", "songti", "serif") or any(k in lowered for k in ("song", "simsun", "times", "georgia")):
        return "song"
    return "classic"


def normalize_latex_font_family(
    global_settings: Optional[Dict[str, Any]],
    raw_font: Optional[str] = None,
) -> str:
    """Resolve explicit LaTeX font choice into 'classic' | 'sans' | 'song' | 'kai'."""
    if raw_font is not None:
        return _map_font_key(raw_font)
    gs = global_settings if isinstance(global_settings, dict) else {}
    builder = gs.get("builderSettings") if isinstance(gs.get("builderSettings"), dict) else {}
    for candidate in (gs.get("latexFontFamily"), builder.get("customFontFamily"), gs.get("fontFamily")):
        mapped = _map_font_key(candidate)
        if mapped != "classic":
            return mapped
    return "classic"


def resolve_section_cjk_command(raw_font: Any) -> Optional[str]:
    """Return scoped CJK family command (\\heiti / \\kaishu / \\songti) if customized."""
    mapped = _map_font_key(raw_font)
    return _CJK_FAMILY_COMMANDS.get(mapped)


def normalize_latex_style_preset(global_settings: Optional[Dict[str, Any]]) -> str:
    gs = global_settings if isinstance(global_settings, dict) else {}
    preset = gs.get("latexStylePreset")
    if isinstance(preset, str) and preset in _VALID_STYLE_PRESETS:
        return preset
    return "classic"


def resolve_global_accent_hex(global_settings: Optional[Dict[str, Any]]) -> Optional[str]:
    """Resolve global LaTeX accent color (RRGGBB) or None when untouched default."""
    gs = global_settings if isinstance(global_settings, dict) else {}
    builder = gs.get("builderSettings") if isinstance(gs.get("builderSettings"), dict) else {}

    candidates: List[Any] = [
        gs.get("latexAccentColor"),
        builder.get("customAccentColor"),
    ]
    accent_key = builder.get("accentColor")
    if accent_key == "black" or builder.get("accentCustomized") or (
        isinstance(accent_key, str) and accent_key != "blue" and accent_key in _BUILDER_ACCENT_HEX
    ):
        candidates.append(_BUILDER_ACCENT_HEX.get(accent_key))
    candidates.append(gs.get("themeColor"))

    for candidate in candidates:
        hex_code = normalize_hex_color(candidate)
        if hex_code:
            return hex_code
    return None


def resolve_global_text_hex(global_settings: Optional[Dict[str, Any]]) -> Optional[str]:
    gs = global_settings if isinstance(global_settings, dict) else {}
    builder = gs.get("builderSettings") if isinstance(gs.get("builderSettings"), dict) else {}
    for candidate in (gs.get("latexTextColor"), builder.get("customTextColor")):
        hex_code = normalize_hex_color(candidate)
        if hex_code:
            return hex_code
    return None


def _build_section_title_format_lines(preset: str, color_cmd: str) -> List[str]:
    if preset == "modern":
        return [
            rf"\titleformat{{\section}}{{\Large\bfseries\raggedright{color_cmd}}}{{}}{{0em}}{{}}[{{\titlerule[1.2pt]}}]",
            r"\titlespacing*{\section}{0cm}{*1.1}{*0.8}",
        ]
    if preset == "minimal":
        return [
            rf"\titleformat{{\section}}{{\large\bfseries\raggedright{color_cmd}}}{{}}{{0em}}{{}}",
            r"\titlespacing*{\section}{0cm}{*0.8}{*0.6}",
        ]
    if preset == "academic":
        return [
            rf"\titleformat{{\section}}{{\Large\scshape\raggedright{color_cmd}}}{{}}{{0em}}{{}}[\titlerule]",
            r"\titlespacing*{\section}{0cm}{*1.2}{*0.9}",
        ]
    if color_cmd:
        return [
            rf"\titleformat{{\section}}{{\Large\scshape\raggedright{color_cmd}}}{{}}{{0em}}{{}}[\titlerule]",
        ]
    return []


def build_latex_style_preamble(global_settings: Optional[Dict[str, Any]]) -> List[str]:
    """Emit preamble lines for non-default CJK font, colors, and section heading style."""
    font_key = normalize_latex_font_family(global_settings)
    preset = normalize_latex_style_preset(global_settings)
    accent_hex = resolve_global_accent_hex(global_settings)
    text_hex = resolve_global_text_hex(global_settings)

    if font_key == "classic" and preset == "classic" and not accent_hex and not text_hex:
        return []

    lines: List[str] = []
    if font_key in _BUNDLED_CJK_FONTS:
        main_otf = _BUNDLED_CJK_FONTS[font_key]
        lines.extend([
            r"\setCJKmainfont[",
            r"  Path = fonts/zh_CN-Adobe/,",
            r"  BoldFont=AdobeHeitiStd-Regular.otf,",
            r"  ItalicFont=AdobeKaitiStd-Regular.otf,",
            r"  SmallCapsFont=AdobeHeitiStd-Regular.otf",
            f"]{{{main_otf}}}",
        ])

    if accent_hex:
        lines.append(f"\\definecolor{{ResumeAccent}}{{HTML}}{{{accent_hex}}}")
    if text_hex:
        lines.append(f"\\definecolor{{ResumeText}}{{HTML}}{{{text_hex}}}")

    color_cmd = r"\color{ResumeAccent}" if accent_hex else ""
    lines.extend(_build_section_title_format_lines(preset, color_cmd))
    return lines


def build_latex_document_start(global_settings: Optional[Dict[str, Any]]) -> List[str]:
    """Emit document-body color directive after \\begin{document} when text color is customized."""
    if resolve_global_text_hex(global_settings):
        return [r"\color{ResumeText}"]
    return []


def lookup_section_style(
    global_settings: Optional[Dict[str, Any]],
    section_id: str,
) -> Optional[Dict[str, Any]]:
    """Lookup per-section override dict supporting frontend/backend section key aliases."""
    if not isinstance(global_settings, dict):
        return None
    styles_map = global_settings.get("sectionStyles")
    if not isinstance(styles_map, dict) or not styles_map:
        return None
    candidates = [section_id, *_SECTION_STYLE_ALIASES.get(section_id, [])]
    seen = set()
    for key in candidates:
        if key in seen:
            continue
        seen.add(key)
        entry = styles_map.get(key)
        if isinstance(entry, dict) and entry:
            return entry
    return None


def _format_extra_fields_html(extra_fields: Any) -> str:
    if not isinstance(extra_fields, list):
        return ""
    chunks: List[str] = []
    for field in extra_fields:
        if not isinstance(field, dict):
            continue
        label = str(field.get("label") or "").strip()
        value = str(field.get("value") or "").strip()
        if not label and not value:
            continue
        if label and value:
            chunks.append(f"<p><strong>{html_escape(label)}：</strong>{html_escape(value)}</p>")
        elif label:
            chunks.append(f"<p><strong>{html_escape(label)}</strong></p>")
        else:
            chunks.append(f"<p>{html_escape(value)}</p>")
    return "".join(chunks)


def prepare_section_resume_data(
    resume_data: Dict[str, Any],
    section_id: str,
    global_settings: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """
    Create a shallow proxy resume dict when per-section/global item font sizes or custom
    extraFields need injection before calling latex_sections generators.
    """
    gs = global_settings if isinstance(global_settings, dict) else (resume_data.get("globalSettings") or {})
    if not isinstance(gs, dict):
        gs = {}
    override = lookup_section_style(gs, section_id)
    item_title_px = _safe_px(override.get("itemTitleFontSize"), 8, 36) if override else None

    if section_id in ("internships", "experience", "workExperience", "work_experience"):
        if item_title_px is not None and not gs.get("companyNameFontSize"):
            proxy = dict(resume_data)
            proxy_gs = dict(gs)
            proxy_gs["companyNameFontSize"] = item_title_px
            proxy["globalSettings"] = proxy_gs
            return proxy
        return resume_data

    if section_id == "education":
        if item_title_px is not None and not gs.get("schoolNameFontSize"):
            proxy = dict(resume_data)
            proxy_gs = dict(gs)
            proxy_gs["schoolNameFontSize"] = item_title_px
            proxy["globalSettings"] = proxy_gs
            return proxy
        return resume_data

    if section_id == "projects":
        fallback_name_px = item_title_px if item_title_px is not None else _safe_px(gs.get("projectNameFontSize"), 8, 36)
        fallback_link_px = _safe_px(gs.get("projectLinkFontSize"), 8, 36)
        if fallback_name_px is None and fallback_link_px is None:
            return resume_data
        projects = resume_data.get("projects")
        if not isinstance(projects, list) or not projects:
            return resume_data
        updated_projects = []
        changed = False
        for item in projects:
            if not isinstance(item, dict):
                updated_projects.append(item)
                continue
            copy_item = dict(item)
            if fallback_name_px is not None and not copy_item.get("projectNameFontSize"):
                copy_item["projectNameFontSize"] = fallback_name_px
                changed = True
            if fallback_link_px is not None and not copy_item.get("projectLinkFontSize"):
                copy_item["projectLinkFontSize"] = fallback_link_px
                changed = True
            updated_projects.append(copy_item)
        if not changed:
            return resume_data
        proxy = dict(resume_data)
        proxy["projects"] = updated_projects
        return proxy

    if section_id in ("openSource", "opensource", "open_source"):
        fallback_name_px = item_title_px if item_title_px is not None else _safe_px(gs.get("projectNameFontSize"), 8, 36)
        fallback_link_px = _safe_px(gs.get("projectLinkFontSize"), 8, 36)
        if fallback_name_px is None and fallback_link_px is None:
            return resume_data
        os_key = "openSource" if isinstance(resume_data.get("openSource"), list) else "opensource"
        items = resume_data.get(os_key)
        if not isinstance(items, list) or not items:
            return resume_data
        updated_items = []
        changed = False
        for item in items:
            if not isinstance(item, dict):
                updated_items.append(item)
                continue
            copy_item = dict(item)
            if fallback_name_px is not None and not copy_item.get("projectNameFontSize"):
                copy_item["projectNameFontSize"] = fallback_name_px
                changed = True
            if fallback_link_px is not None and not copy_item.get("repoUrlFontSize"):
                copy_item["repoUrlFontSize"] = fallback_link_px
                changed = True
            updated_items.append(copy_item)
        if not changed:
            return resume_data
        proxy = dict(resume_data)
        proxy[os_key] = updated_items
        return proxy

    if isinstance(section_id, str) and section_id.startswith("custom_"):
        custom_data = resume_data.get("customData")
        if not isinstance(custom_data, dict):
            return resume_data
        items = custom_data.get(section_id)
        if not isinstance(items, list) or not items:
            return resume_data
        has_extra = any(isinstance(it, dict) and isinstance(it.get("extraFields"), list) and it.get("extraFields") for it in items)
        if not has_extra:
            return resume_data
        updated_custom = []
        for item in items:
            if not isinstance(item, dict):
                updated_custom.append(item)
                continue
            extra_html = _format_extra_fields_html(item.get("extraFields"))
            if not extra_html:
                updated_custom.append(item)
                continue
            copy_item = dict(item)
            existing_desc = copy_item.get("description") or ""
            copy_item["description"] = f"{extra_html}{existing_desc}" if isinstance(existing_desc, str) else extra_html
            updated_custom.append(copy_item)
        proxy = dict(resume_data)
        proxy_custom = dict(custom_data)
        proxy_custom[section_id] = updated_custom
        proxy["customData"] = proxy_custom
        return proxy

    return resume_data


def _split_heading_and_body(section_lines: List[str]) -> tuple[List[str], List[str]]:
    """Split lines right after \\section / \\datedsection so body typography does not alter heading."""
    for idx, line in enumerate(section_lines):
        stripped = line.lstrip()
        if stripped.startswith(r"\section") or stripped.startswith(r"\datedsection"):
            return section_lines[: idx + 1], section_lines[idx + 1 :]
    return [], section_lines


def apply_section_style_overrides(
    section_id: str,
    section_lines: List[str],
    global_settings: Optional[Dict[str, Any]] = None,
) -> List[str]:
    """Wrap generated section lines in a scoped \\begingroup ... \\endgroup when overrides exist."""
    if not section_lines:
        return []
    override = lookup_section_style(global_settings, section_id)
    if not override:
        return section_lines

    accent_hex = normalize_hex_color(override.get("accentColor"))
    text_hex = normalize_hex_color(override.get("textColor"))
    cjk_cmd = resolve_section_cjk_command(override.get("fontFamily"))
    raw_style = override.get("style")
    module_style = raw_style if isinstance(raw_style, str) and raw_style in _VALID_MODULE_STYLES else "default"
    raw_density = override.get("density")
    density = raw_density if raw_density in ("compact", "normal", "relaxed") else "normal"
    title_px = _safe_px(override.get("titleFontSize"), 10, 36)
    body_px = _safe_px(override.get("bodyFontSize"), 9, 24)

    has_override = any([
        accent_hex,
        text_hex,
        cjk_cmd,
        module_style != "default",
        density != "normal",
        title_px is not None,
        body_px is not None,
    ])
    if not has_override:
        return section_lines

    pre_heading_cmds: List[str] = [r"\begingroup"]

    if accent_hex or module_style != "default" or title_px is not None:
        if title_px is not None:
            title_pt = _px_to_pt(title_px)
            title_size_cmd = f"\\fontsize{{{title_pt:.1f}pt}}{{{round(title_pt * 1.2, 1):.1f}pt}}\\selectfont"
        else:
            title_size_cmd = r"\large" if module_style in ("minimal", "compact") else r"\Large"

        color_cmd = f"\\color[HTML]{{{accent_hex}}}" if accent_hex else (
            r"\color{ResumeAccent}" if resolve_global_accent_hex(global_settings) else ""
        )
        weight_cmd = r"\bfseries" if module_style in ("card", "minimal", "compact") else r"\scshape"
        if module_style == "minimal":
            rule_suffix = ""
        elif module_style == "card":
            rule_suffix = r"[{\titlerule[1.2pt]}]"
        else:
            rule_suffix = r"[\titlerule]"
        pre_heading_cmds.append(
            rf"\titleformat{{\section}}{{{title_size_cmd}{weight_cmd}\raggedright{color_cmd}}}{{}}{{0em}}{{}}{rule_suffix}"
        )

    if density == "compact" or module_style == "compact":
        pre_heading_cmds.append(r"\titlespacing*{\section}{0cm}{*0.6}{*0.5}")
    elif density == "relaxed":
        pre_heading_cmds.append(r"\titlespacing*{\section}{0cm}{*1.4}{*1.1}")

    body_cmds: List[str] = []
    if cjk_cmd:
        body_cmds.append(cjk_cmd)
    if text_hex:
        body_cmds.append(f"\\color[HTML]{{{text_hex}}}")
    if body_px is not None:
        body_pt = _px_to_pt(body_px)
        body_cmds.append(f"\\fontsize{{{body_pt:.1f}pt}}{{{round(body_pt * 1.35, 1):.1f}pt}}\\selectfont")

    head_part, tail_part = _split_heading_and_body(section_lines)
    if not head_part and cjk_cmd:
        pre_heading_cmds.append(cjk_cmd)

    result: List[str] = []
    result.extend(pre_heading_cmds)
    result.extend(head_part)
    if head_part:
        result.extend(body_cmds)
    else:
        for cmd in body_cmds:
            if cmd != cjk_cmd:
                result.append(cmd)
    result.extend(tail_part)
    result.append(r"\endgroup")
    return result
