# ResumeData Schema & Field Conventions

Run `resume-agent schema` at any time to inspect the live JSON Schema generated from `backend/cli/schema.py:ResumeDataModel`.

> Generated document. Field names, types, required/optional status, the eight
> HTML rich-text fields, the plain-text field list and the built-in company logo
> keys are rendered from code by `resume-agent skill build`. Edit
> `core/references/schema.md.in` (prose) or `core/references/field_notes.toml`
> (per-field wording) instead of editing the output.

## 1. Top-Level `ResumeData` Keys

### Required Keys (all 18 must be present)

| Key | Type | Notes |
| :--- | :--- | :--- |
| `id` | `string` (non-empty) | e.g. `"resume_1730000000000"` or UUID |
| `title` | `string` | Workspace document title, e.g. `"我的简历"` |
| `createdAt` | `string` | ISO-8601 timestamp |
| `updatedAt` | `string` | ISO-8601 timestamp |
| `templateId` | `string \| null` | Keep `null` for standard LaTeX template |
| `basic` | `BasicInfo` | Candidate header & contact info |
| `education` | `Education[]` | Education entries |
| `experience` | `Experience[]` | Internship entries (`实习经历`) |
| `projects` | `Project[]` | Project entries (`项目经历`) |
| `openSource` | `OpenSource[]` | Open-source entries (`开源经历`) |
| `awards` | `Award[]` | Honors & awards (`荣誉奖项`) |
| `customData` | `Record<string, CustomItem[]>` | Keyed by `custom_*` section ID (e.g. `custom_research`) |
| `selfEvaluation` | `string` (HTML) | Summary / self-evaluation (`自我评价`) |
| `skillContent` | `string` (HTML) | Technical skills (`专业技能`) |
| `activeSection` | `string` | Active UI tab, default `"basic"` |
| `draggingProjectId` | `string \| null` | Keep `null` |
| `menuSections` | `MenuSection[]` | Controls section titles, enabled flags, and PDF section order |
| `globalSettings` | `GlobalSettings` | Typography, spacing, and LaTeX layout settings |

### Optional Top-Level Keys

| Key | Type | Notes |
| :--- | :--- | :--- |
| `templateType` | `"latex" \| "html" \| null` | Default `"latex"`. Supports both `"latex"` (XeLaTeX engine) and `"html"` (HTML templates & Chrome CDP A4 PDF export) |
| `alias` | `string \| null` | Optional workspace remark/tag |
| `workExperience` | `Experience[] \| null` | Full-time work experience (`工作经历`), separate from `experience` (`实习经历`) |

---

## 2. Rich-Text HTML vs Plain-Text Convention

### Exactly 8 HTML Rich-Text Fields

Use `<p>`, `<ul class="custom-list"><li><p>...</p></li></ul>`, `<ol>`, `<strong>`, `<em>`, `<a href="...">`, `<br>` ONLY in these 8 paths:

1. `education[*].description`
2. `workExperience[*].details`
3. `experience[*].details`
4. `projects[*].description`
5. `openSource[*].description`
6. `customData[*][*].description`
7. `selfEvaluation`
8. `skillContent`

Recommended bullet pattern:
```html
<ul class="custom-list"><li><p><strong>高并发网关</strong>：重构核心限流链路，峰值吞吐提升 45%，P99 延迟降至 12ms</p></li></ul>
```

### Plain-Text Fields (No HTML Tags!)

- **`awards[*].description` is PLAIN TEXT ONLY.** The LaTeX awards generator escapes it directly via `escape_latex`; HTML tags like `<p>` will appear literally in the rendered PDF.

All title and header fields below must be plain strings, with no HTML tags:

- `awards[*].description`
- `awards[*].title`
- `awards[*].issuer`
- `awards[*].date`
- `basic.name`
- `basic.title`
- `basic.email`
- `basic.phone`
- `basic.location`
- `basic.employementStatus`
- `basic.workYears`
- `basic.birthDate`
- `basic.blog`
- `education[*].school`
- `education[*].major`
- `education[*].degree`
- `workExperience[*].company`
- `workExperience[*].position`
- `experience[*].company`
- `experience[*].position`
- `projects[*].name`
- `projects[*].role`
- `openSource[*].name`
- `openSource[*].role`
- `customData[*][*].title`
- `customData[*][*].subtitle`

---

## 3. Sub-Object Schemas

### `basic` (`BasicInfo`)
- Required: `name`, `title` (target role), `email`, `phone`, `location` (`string`, use `""` when omitted).
- Optional:
  - `birthDate`: `"YYYY-MM"` or `"YYYY-MM-DD"`
  - `employementStatus`: e.g. `"26届应届"` or `"在职-考虑机会"` (note spelling `employementStatus` with `e`)
  - `workYears`: e.g. `"3年经验"`
  - `blog`: URL string, e.g. `"https://github.com/username"`
  - `photo`: CLI accepts local PNG/JPEG/PDF/WebP file path or `data:image/...;base64,...` (or `https://...` with `--online`). Use `cococv assets optimize <file> -o photo.jpg --kind photo` (or `python3 scripts/cococv_local.py assets optimize ...`) to crop, strip EXIF, and optimize user photos before embedding.
  - `photoOffsetX`, `photoOffsetY`, `photoWidthCm`, `photoHeightCm`: `number`

### `education[*]` (`Education`)
- Required: `id` (non-empty `string`), `school`, `major`, `degree`, `startDate`, `endDate`.
- Optional: `gpa`, `description` (HTML), `visible` (`boolean`), `schoolNameFontSize` (`number`), `schoolLogo` (built-in Chinese school name key, e.g. `"北京大学"`, or local image file path in CLI/Skill mode), `schoolLogoSize` (`number`).
- Built-in `schoolLogo` keys (`images/school_logo/` & `images/manifest.json`): `东北大学`, `中央民族大学`, `中山大学`, `兰州大学`, `北京交通大学`, `北京化工大学`, `北京大学`, `北京林业大学`, `北京航天航空大学`, `北京邮电大学`, `华中农业大学`, `华南理工大学`, `南京航天航空大学`, `南京邮电大学`, `合肥工业大学`, `吉林大学`, `哈尔滨工业大学`, `四川大学`, `太原理工大学`, `广东工业大学`, `广东药科大学`, `杭州电子科技大学`, `深圳大学`, `清华大学`, `电子科技大学`, `西北大学`, `西藏大学`, `重庆大学`, `重庆邮电大学`, `香港中文大学`, `香港科技大学`.

### `workExperience[*]` and `experience[*]` (`Experience`)
- Required: `id`, `company`, `position`, `date`, `details` (HTML).
- Optional: `visible` (`boolean`), `companyNameFontSize` (`number`), `companyLogo` (`string` built-in key or local image file path in CLI/Skill mode), `companyLogoSize` (`number`).
- Built-in `companyLogo` keys (`images/logo/` & `images/manifest.json`): `bytedance`, `bytedance-icon`, `tencent`, `tencentcloud`, `alibaba`, `meituan`, `kuaishou`, `baidu`, `jd`, `huawei`, `xiaohongshu`, `netease`, `xiaomi`, `didi`, `pinduoduo`, `bilibili`, `antgroup`, `microsoft`, `google`, `apple`, `deeplang`, `meshy`, `karis`, `云鲸`, `同花顺`, `宁波银行`, `影石`, `智谱`, `科大讯飞`.

### `projects[*]` (`Project`)
- Required: `id`, `name`, `role`, `date`, `description` (HTML).
- Optional: `visible` (`boolean`, default `true`), `link` (`string`), `projectNameFontSize` (`number`), `projectLinkFontSize` (`number`).

### `openSource[*]` (`OpenSource`)
- Required: `id`, `name`, `description` (HTML).
- Optional: `repo` (URL `string`), `role`, `date`, `visible` (`boolean`), `projectNameFontSize` (`number`), `repoUrlFontSize` (`number`).

### `awards[*]` (`Award`)
- Required: `id`, `title`.
- Optional: `issuer`, `date`, `description` (**plain text only**), `visible` (`boolean`).

### `customData[sectionId][*]` (`CustomItem`)
- `sectionId` must start with `custom_` (for example `"custom_research"`) and match an entry in `menuSections` with `"id": sectionId` and `"enabled": true`.
- Required per item: `id`, `title`, `subtitle`, `dateRange`, `description` (HTML).
- Optional: `visible` (`boolean`, default `true`).

### `menuSections[*]` (`MenuSection`)
- Required: `id`, `title`, `icon`, `enabled` (`boolean`), `order` (`integer`).
- Standard IDs: `basic`, `education`, `workExperience`, `experience`, `projects`, `openSource`, `skills`, `awards`, `selfEvaluation`, `custom_research`.
- PDF section rendering follows the order of enabled non-`basic` entries in `menuSections`.

### `globalSettings` (`GlobalSettings`)
- Key LaTeX options:
  - `latexFontSize`: integer `8`..`12` (default `11`)
  - `latexMargin`: `"tight" | "compact" | "standard" | "relaxed" | "wide"` (default `"standard"`)
  - `latexLineSpacing`: `0.8`..`2.0` (default `1.15`)
  - `experienceListType`: `"none" | "unordered" | "ordered"`
  - `awardsListType`: `"unordered" | "ordered"`
  - `birthDateDisplayMode`: `"birthDate" | "age"`
  - `fieldLabelModes`: map of `title | birthDate | email | phone | location | blog | workYears` to `"icon" | "text" | "none"`

#### HTML / ASu typography

These controls apply to `asu-tech`, `asu-01`..`asu-18`, and `html-classic`, including HTML-engine PDF/PNG exports:

| `globalSettings` key | Meaning |
| --- | --- |
| `baseFontSize` | Body size in **px**, positive finite number |
| `headerSize` | Section-title size in **px**, exact (not the candidate name) |
| `subheaderSize` | Item-title size in **px**, exact |
| `lineHeight` | Positive finite unitless line-height multiplier |
| `fontFamily` | Font name or comma-separated font stack, e.g. `"PingFang SC", sans-serif`. No CSS expressions or declarations |
| `sectionSpacing` | Gap between sections in **px**, finite number >= 0 |
| `sectionStyles` | Map keyed by section ID (including `custom_*`), with exact positive finite px values `titleFontSize`, `itemTitleFontSize`, `bodyFontSize` |

JSON sizes are numbers, not strings with units. Invalid/nonfinite values and unsafe font stacks are ignored by the HTML renderer.
Omitted settings use template defaults: ASu-Tech body **10.5pt**, section title **13.5pt**, candidate name **20pt**. ASu variants use **9.8pt**, **13.5pt**, **20pt** respectively. HTML-classic keeps its existing defaults.
Explicit global values are honored even when they equal editor defaults such as `16`, `1.5`, or `20`.

`globalSettings.builderSettings` supports:

- `fontSize.base`: levels `1..5` map to `11, 12, 14, 15, 16` **px**. Default level `3` leaves template/global sizing intact.
- `fontSize.headerScale`: levels `1..5` map to candidate-name scales `1.5, 1.75, 2, 2.25, 2.5` and section-title scales `1, 1.1, 1.2, 1.3, 1.4`. Defaults are `2` and `1.2`. Ratios are relative to those defaults and to the resolved body size.
- `customBaseFontSizePx`, `customLineHeight`, `customFontFamily`: explicit body-size, line-height, and safe font overrides.
- `spacing.lineHeight`: nondefault levels `1, 2, 4, 5` map to `1.15, 1.25, 1.45, 1.55`.
- `fontCustomized: true` enables `fontSize.bodyFont` / `fontSize.headerFont` when no explicit font family is supplied.

Precedence:

1. A module's `sectionStyles[id]` exact size wins over global sizes and builder scaling.
2. Explicit `headerSize` / `subheaderSize` are exact px values, never multiplied by builder scales.
3. Body size: CLI `--font-size` > builder `customBaseFontSizePx` > nondefault builder `fontSize.base` > legacy global `fontSize` (`7..13` means pt, `>13..24` means px) > global `baseFontSize` (px) > template default.
4. Line height: builder custom > nondefault builder level > global > template default. Font family: builder custom > global > customized builder font > template default.

Example (inside a ResumeData object):

```json
{
  "globalSettings": {
    "baseFontSize": 14,
    "headerSize": 18,
    "subheaderSize": 15,
    "lineHeight": 1.4,
    "fontFamily": "\"PingFang SC\", sans-serif",
    "sectionSpacing": 12,
    "builderSettings": {"fontSize": {"base": 3, "headerScale": 3}},
    "sectionStyles": {
      "projects": {"titleFontSize": 19, "itemTitleFontSize": 16, "bodyFontSize": 13},
      "custom_research": {"titleFontSize": 17}
    }
  }
}
```

Both CLI entrypoints accept **HTML/ASu-only** flags `--font-size` and `--section-title-size`:

```bash
cococv render resume.json -o resume.html --template asu-tech --font-size 10.5pt --section-title-size 18px
python3 scripts/cococv_local.py render resume.json -o resume.pdf --template asu-tech --font-size 14.5 --section-title-size 13.5pt
```

Bare numbers mean px. Integer/decimal values with `px` or `pt` are accepted (`1pt = 4/3px`), while nonpositive/nonfinite or malformed sizes are rejected.
Flags modify only an in-memory copy, never the input JSON. `--font-size` beats existing builder and legacy body sizes. `--section-title-size` sets global `headerSize` but preserves module overrides.
The LaTeX engine rejects these flags rather than silently ignoring them. Use the `latexFontSize` / `latexLineSpacing` JSON controls for LaTeX.
