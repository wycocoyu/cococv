"""Issue #112 backend tests: LaTeX style presets, CJK fonts, colors, per-section overrides, and schema validation."""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from backend.cli.schema import ResumeDataModel
from backend.latex_generator import json_to_latex
from backend.latex_style import (
    apply_section_style_overrides,
    build_latex_document_start,
    build_latex_style_preamble,
    normalize_hex_color,
    normalize_latex_font_family,
    prepare_section_resume_data,
)


def _sample_resume(**global_overrides):
    return {
        "name": "张测试",
        "contact": {"phone": "13800000000", "email": "candidate@example.com", "location": "上海"},
        "objective": "后端工程师",
        "education": [
            {
                "title": "示例大学",
                "subtitle": "计算机科学",
                "degree": "硕士",
                "date": "2021.09 - 2024.06",
                "details": ["专业排名前 5%"],
            }
        ],
        "workExperience": [
            {
                "title": "星河科技",
                "subtitle": "核心开发",
                "date": "2024.07 - 至今",
                "highlights": ["主导分布式缓存改造"],
            }
        ],
        "projects": [
            {
                "title": "高并发网关",
                "subtitle": "负责人",
                "date": "2023.08 - 2024.01",
                "highlights": ["QPS 提升至 120k"],
                "link": "https://example.com/gw",
            }
        ],
        "customData": {
            "custom_certs": [
                {
                    "id": "c-1",
                    "title": "语言能力",
                    "subtitle": "雅思 7.5",
                    "dateRange": "2025",
                    "description": "",
                    "extraFields": [{"id": "f1", "label": "阅读", "value": "8.5"}],
                }
            ]
        },
        "sectionOrder": ["education", "workExperience", "projects", "custom_certs"],
        "sectionTitles": {"education": "学历背景", "custom_certs": "语言与证书"},
        "globalSettings": global_overrides,
    }


def test_default_settings_zero_regression():
    resume = _sample_resume()
    tex = json_to_latex(resume, section_order=resume["sectionOrder"])
    assert build_latex_style_preamble({}) == []
    assert build_latex_document_start({}) == []
    assert r"\usepackage{zh_CN-Adobefonts_external}" in tex
    assert r"\definecolor{ResumeAccent}" not in tex
    assert r"\setCJKmainfont[" not in tex
    assert r"\begingroup" not in tex


def test_hex_color_validation_rejects_latex_injection():
    assert normalize_hex_color("#151515") == "151515"
    assert normalize_hex_color("#abc") == "AABBCC"
    assert normalize_hex_color("black") == "151515"
    assert normalize_hex_color("#151515}\\write18{id}") is None
    assert normalize_hex_color("red;color") is None
    assert normalize_hex_color(123) is None


def test_bundled_cjk_fonts_only_and_never_missing_fangsong():
    fonts_dir = Path(__file__).resolve().parents[2] / "latex-resume-template" / "fonts" / "zh_CN-Adobe"
    available_otfs = {p.name for p in fonts_dir.glob("*.otf")}
    assert "AdobeSongStd-Light.otf" in available_otfs
    assert "AdobeHeitiStd-Regular.otf" in available_otfs
    assert "AdobeKaitiStd-Regular.otf" in available_otfs
    assert "AdobeFangsongStd-Regular.otf" not in available_otfs

    for preset in ("sans", "song", "kai"):
        preamble = "\n".join(build_latex_style_preamble({"latexFontFamily": preset}))
        assert "AdobeFangsongStd-Regular.otf" not in preamble
        assert "Path = fonts/zh_CN-Adobe/" in preamble

    assert normalize_latex_font_family({"fontFamily": "PingFang SC"}) == "sans"
    assert normalize_latex_font_family({"fontFamily": "SimSun"}) == "song"


def test_plain_black_modern_preset_and_text_color_in_tex():
    resume = _sample_resume(
        latexStylePreset="modern",
        latexFontFamily="sans",
        latexAccentColor="#151515",
        latexTextColor="#222222",
    )
    tex = json_to_latex(resume, section_order=resume["sectionOrder"])
    assert r"\definecolor{ResumeAccent}{HTML}{151515}" in tex
    assert r"\definecolor{ResumeText}{HTML}{222222}" in tex
    assert r"\color{ResumeText}" in tex
    assert r"\titleformat{\section}{\Large\bfseries\raggedright\color{ResumeAccent}}" in tex
    assert r"AdobeHeitiStd-Regular.otf" in tex
    assert r"\section{学历背景}" in tex


def test_per_section_style_overrides_and_item_title_font_fallback():
    resume = _sample_resume(
        projectNameFontSize=20,
        projectLinkFontSize=11,
        sectionStyles={
            "projects": {
                "style": "card",
                "accentColor": "#dc2626",
                "textColor": "#333333",
                "fontFamily": "kai",
                "titleFontSize": 22,
                "bodyFontSize": 13,
                "density": "compact",
            },
            "education": {
                "itemTitleFontSize": 18,
            },
        },
    )
    tex = json_to_latex(resume, section_order=resume["sectionOrder"])
    assert r"\begingroup" in tex
    assert r"\endgroup" in tex
    assert r"\color[HTML]{DC2626}" in tex
    assert r"\color[HTML]{333333}" in tex
    assert r"\kaishu" in tex
    assert r"\titlerule[1.2pt]" in tex
    assert r"\titlespacing*{\section}{0cm}{*0.6}{*0.5}" in tex
    # itemTitleFontSize / projectNameFontSize fallback applied into latex_sections output
    assert r"\fontsize{15pt}" in tex  # 20px * 0.75 = 15pt
    assert r"\fontsize{13.5pt}" in tex  # 18px * 0.75 = 13.5pt
    # Custom extraFields formatted safely
    assert "阅读" in tex
    assert "8.5" in tex


def test_apply_section_style_overrides_no_change_without_override():
    lines = [r"\section{教育经历}", r"\datedsubsection{示例大学}{2021 - 2024}"]
    assert apply_section_style_overrides("education", lines, {}) == lines
    proxy = prepare_section_resume_data(_sample_resume(), "skills", {})
    assert proxy["name"] == "张测试"


def test_workspace_v2_payload_with_styles_and_custom_configs_passes_cli_schema():
    payload = {
        "id": "res-1",
        "title": "测试",
        "createdAt": "2026-01-01T00:00:00Z",
        "updatedAt": "2026-01-01T00:00:00Z",
        "templateId": "asu-tech",
        "templateType": "html",
        "basic": {
            "name": "张测试",
            "title": "开发",
            "email": "candidate@example.com",
            "phone": "13800000000",
            "location": "上海",
        },
        "education": [
            {
                "id": "e1",
                "school": "示例大学",
                "major": "CS",
                "degree": "本科",
                "startDate": "2018.09",
                "endDate": "2022.06",
                "schoolNameFontSize": 18,
            }
        ],
        "experience": [],
        "projects": [
            {
                "id": "p1",
                "name": "测试项目",
                "role": "作者",
                "date": "2023",
                "description": "",
                "projectNameFontSize": 17,
                "projectLinkFontSize": 11,
            }
        ],
        "openSource": [],
        "awards": [],
        "customData": {
            "custom_research": [
                {
                    "id": "c1",
                    "title": "论文",
                    "subtitle": "一作",
                    "dateRange": "2024",
                    "description": "<p>摘要</p>",
                    "visible": True,
                }
            ]
        },
        "selfEvaluation": "",
        "skillContent": "",
        "activeSection": "basic",
        "draggingProjectId": None,
        "menuSections": [
            {"id": "basic", "title": "基本信息", "icon": "👤", "enabled": True, "order": 0},
            {"id": "custom_research", "title": "我的论文", "icon": "🔬", "enabled": True, "order": 1},
        ],
        "globalSettings": {
            "themeColor": "#151515",
            "fontFamily": "PingFang SC",
            "baseFontSize": 14,
            "latexFontFamily": "sans",
            "latexAccentColor": "#151515",
            "latexTextColor": "#1f2937",
            "latexStylePreset": "modern",
            "sectionStyles": {
                "projects": {"style": "card", "accentColor": "#151515", "titleFontSize": 19}
            },
            "customSectionConfigs": {
                "custom_research": {
                    "layout": "text",
                    "fields": [{"key": "description", "label": "正文", "visible": True}],
                }
            },
            "builderSettings": {
                "template": "asu-tech",
                "presetMode": "custom-base",
                "accentColor": "black",
                "customAccentColor": "#151515",
            },
        },
    }
    validated = ResumeDataModel.model_validate(payload)
    assert validated.globalSettings is not None
    assert validated.globalSettings.themeColor == "#151515"
