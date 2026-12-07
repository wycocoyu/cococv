# CocoCV Agent Skills & CLI 完整使用指南

> 在 Codex、Claude Code、Cursor、OpenCode、Antigravity、Pi、WorkBuddy 等本地 AI 助手里直接制作、诊断并导出简历，或通过 `cococv` / `resume-agent` 命令行完成自动化校验、离线渲染与云端同步。

## 实战演示（Codex 桌面端 · XeLaTeX 为主 / HTML 为辅）

https://github.com/user-attachments/assets/4422d417-f957-4c53-acce-8214cd19273f

> 完整演示：模板广场复制经典 LaTeX 口令 → Codex 桌面端本地直读 PDF（自动配校徽与大厂 Logo、缺项标 `【待补】`）→ 确认上云 60 分钟链接直出高清 XeLaTeX 并在双栏工作台精排 → 同时保留纯离线本地 HTML / 画廊辅助能力

---

## 30 秒选路线

| 路线 | 适合人群 | 所需环境 | 解锁能力 |
| :--- | :--- | :--- | :--- |
| **路线 A：只装 Agent Skill（推荐 90% 用户）** | 想在 AI 对话里直接导入旧简历、问答成稿并主出经典 XeLaTeX PDF | **仅需 Python 3.10+**（零依赖，无需 `pip install`、无需本地装 TeX Live、无需登录） | 本地直读 PDF/Word/MD/HTML/截图、自动配大厂 Logo 与高校校徽、零幻觉标 `【待补】`、确认后 60 分钟链接直出云端 **XeLaTeX** 高清一页纸，并附带 20 套本地 HTML 零依赖离线辅助 |
| **路线 B：安装完整 `cococv` CLI** | 开发者、CI/自动化脚本、希望本机离线编译 XeLaTeX 或同步云端工作台 | Python 3.10+ + `pip/uv`（可选本机 XeLaTeX） | 包含路线 A 全部能力，额外提供本机离线 `xelatex` 编译、`schema`、`sync`（工作台拉取/推送）以及 `skill` 多宿主托管安装 |

---

## 一、安装指南

### 方式 1：免装 CLI，复制 Skill 目录即用（全宿主通用，最快）

Skill 目录 [`skills/resume-agent/`](../skills/resume-agent/) 已内嵌纯标准库脚本 `scripts/cococv_local.py` 与 `scripts/html_generator.py`，拉取仓库后直接复制到对应宿主的 skills 目录即可使用：

```bash
git clone --depth 1 https://github.com/wycocoyu/cococv.git
```

按你使用的 AI 宿主执行对应一行复制命令：

| AI 宿主 | 复制命令（用户级全局生效） | 触发方式 |
| :--- | :--- | :--- |
| **Codex（CLI / Desktop）** | `mkdir -p ~/.codex/skills && cp -R cococv/skills/resume-agent ~/.codex/skills/` | 输入 `$resume-agent` |
| **Claude Code** | `mkdir -p ~/.claude/skills && cp -R cococv/skills/resume-agent ~/.claude/skills/` | 直接说「用 resume-agent 做简历」（按 description 自动加载） |
| **Cursor / OpenCode / Antigravity（通用标准）** | `mkdir -p ~/.agents/skills && cp -R cococv/skills/resume-agent ~/.agents/skills/` | 直接说「用 resume-agent 做简历」 |
| **Pi** | `mkdir -p ~/.pi/agent/skills && cp -R cococv/skills/resume-agent ~/.pi/agent/skills/` | 输入 `/skill:resume-agent` |
| **WorkBuddy / CodeBuddy** | `mkdir -p ~/.codebuddy/skills && cp -R cococv/skills/resume-agent ~/.codebuddy/skills/` | 对话自动触发（也可在桌面端「Skills → Upload Skill」导入） |

> 提示：若只需要在当前项目目录生效，可复制到项目下的 `.agents/skills/resume-agent`、`.codex/skills/resume-agent` 或 `.claude/skills/resume-agent`。

### 方式 2：通过插件清单直装（Codex / Claude Code）

仓库根目录已内置官方插件清单：

- **Codex Plugin**：[`.codex-plugin/plugin.json`](../.codex-plugin/plugin.json)（指向 `./skills/`，带 3 条开箱即用预设提示词）
- **Claude Code Plugin / Marketplace**：[`.claude-plugin/marketplace.json`](../.claude-plugin/marketplace.json) 与 [`.claude-plugin/plugin.json`](../.claude-plugin/plugin.json)

### 方式 3：安装完整 CLI 并托管安装 Skill

如果你同时想在终端运行 `cococv` / `resume-agent` 命令，或使用带 SHA-256 漂移检测与安全卸载的 `skill install` 管理器，可先安装 CLI（`cococv` 与 `resume-agent` 为完全等价的双命令别名）：

```bash
# 方式 A：从 GitHub 直接安装（推荐）
pip install "git+https://github.com/wycocoyu/cococv.git"

# 方式 B：在已克隆的本地仓库中用 uv 可编辑安装
uv pip install -e .

# 验证安装成功
cococv --help
```

安装完成后，即可用 CLI 管理内置的 4 个官方宿主适配器（`codex`、`claude`、`pi`、`workbuddy`）：

```bash
# 查看内置宿主适配器与默认探测路径
cococv skill list

# 先预览安装计划（不写盘）
cococv skill install --harness codex --dry-run

# 安装到指定宿主，或一次安装全部 4 个内置宿主
cococv skill install --harness codex
cococv skill install --harness all

# 安装到自定义目录（如通用的 ~/.agents/skills 或 Cursor/OpenCode 目录）
cococv skill install --harness codex --path ~/.agents/skills/resume-agent

# 检查已安装 Skill 的版本与文件漂移状态（只读）
cococv skill status

# 安全卸载（自动保留用户手动改过的文件）
cococv skill uninstall --harness codex
```

---

## 二、4 个高频实战场景（XeLaTeX 主推 · HTML 辅助）

### 场景 1（核心主推）：本地直读旧简历 → 经典 XeLaTeX 一页纸高清出稿

普通电脑通常没有安装数 GB 的 TeX Live 环境。CocoCV Skill 把「本地隐私解析」和「云端 XeLaTeX 精排」接成顺滑闭环：

1. 直接在对话里发本地旧简历路径（PDF / Word / Markdown / HTML / 截图），Agent 静默调用 `cococv_local.py read-source` 离线提取文字（macOS 无 PyMuPDF 时也会无弹窗逐页转图），用本机 AI 额度完成解析、匹配大厂 Logo 与高校校徽，缺数据统一标 `【待补】`，完全省掉网站云端 OCR
2. 校验通过后，Agent 停下来征求你的明确同意，绝不擅自上传
3. 回复 **「确认上云」** 后，后台调用 `handoff` 生成一条 60 分钟专属链接，点开 [**cococv.cn**](https://cococv.cn) 即可一键编译并下载带校徽、大厂 Logo 与中文可复制检索的 **经典 XeLaTeX 高清 PDF**，也能免登录存到网页双栏工作台继续微调（若你本机已装好 `cococv` CLI 与 `xelatex`，则会直接离线编译出 PDF）

```text
用 $resume-agent 按模板 default 做一份简历，读取我本地的 ~/Downloads/我的旧简历.pdf，自动匹配校徽和大厂 Logo，缺失指标标【待补】绝不编造，整理好后给我生成 60 分钟链接去 CocoCV 编译经典 LaTeX PDF。
```

### 场景 2：没有现成简历，分轮问答与本地代码仓掘金成稿

不知道怎么写简历时，直接说从零开始。Agent 不会一次性甩十几项长表单，而是每轮最多追问 3 个关键问题；同时支持只读扫描你本机的 Git 代码仓库（读取 `README`、`git log --author`、核心模块与设计文档），从真实提交与技术取舍中提炼经得起面试追问的项目亮点，缺失的线上指标统一标为 `【待补】` 绝不编造，整理完毕后再一键出经典 XeLaTeX 或本地 HTML：

```text
用 $resume-agent 从零开始帮我做一份 AI Agent / 全栈工程师单页简历（经典 LaTeX 版式），我把本地代码仓库路径和几段零散笔记发你，只读提炼我的真实提交贡献，缺失数据标【待补】。
```

### 场景 3：网页模板中心「复制口令」一键联动

1. 打开公开模板广场 [**cococv.cn/templates**](https://cococv.cn/templates)（免登录预览全部 27 套真实样式）
2. 首推选中 **Classic LaTeX (`default`)**（或任意 ASu HTML 模板），点击 **「复制口令」**（例如 `用 $resume-agent 按模板 default 做一份简历`）
3. 粘贴回 Codex / Claude Code / Cursor 即可直接套用

### 场景 4（纯离线辅助）：完全不上云，用本地 HTML 模板秒出与 21 套画廊对比

如果你希望整份简历 100% 不离开本机、或者想先一次性看多种版式风格对比，随时可切到零依赖本地 HTML 辅助路线（仅需 Python 3.10+）：

```bash
# 本地秒出可编辑 HTML 与 A4 PDF（通过本机 Headless Chrome CDP）
python3 skills/resume-agent/scripts/cococv_local.py render resume.json -o resume.pdf --template asu-tech --png --json

# 用自己的真实简历一次性生成 21 套模板同屏对比画廊
python3 skills/resume-agent/scripts/cococv_local.py templates \
  --gallery template-gallery.html \
  --resume resume.json --json
```

模板速选（LaTeX 首推，HTML 离线辅助）：

| 求职场景 | 推荐模板 ID | 版式特点 | 渲染方式 |
| :--- | :--- | :--- | :--- |
| **校招 / 社招首推（经典 XeLaTeX 一页纸）** | `default` | 自动嵌高校校徽、大厂 Logo 与 `\faGithub` 图标，中文 100% 可复制 | 确认后 `handoff` 上云编译（装有本机 `xelatex` 时离线直出） |
| 纯离线技术单栏（HTML 辅助默认） | `asu-tech` | ASu 标准单栏，蓝标题线与浅灰经历条 | 零依赖本地直出 |
| 纯离线简洁单页投递 | `asu-01` / `asu-02` | 经典蓝线 / 蓝底色块条 | 零依赖本地直出 |
| 多段实习 / 侧栏平衡留白 | `asu-03` / `asu-05` / `asu-13` | 左侧时间轴 / 灰调侧栏 / 纯黑紧凑侧栏 | 零依赖本地直出 |
| 资深研发 / 学术双页 | `asu-06` / `asu-08` / `asu-16` / `asu-17` / `asu-18` | 双页时间轴 / 双栏双页 / 纯黑学术双页 | 零依赖本地直出 |

---

## 三、完整 CLI 与零依赖脚本命令速查

### 双引擎能力对照

| 子命令 | 完整 CLI (`cococv` / `resume-agent`) | 零依赖脚本 (`cococv_local.py`) | 用途 |
| :--- | :---: | :---: | :--- |
| `env` | — | ✅ | 探测本机 Python / Chrome / PyMuPDF / XeLaTeX / CLI 能力 |
| `templates` | — | ✅ | 列出 21 套内置模板，或用 `--gallery` 生成同屏预览画廊 |
| `read-source` | — | ✅ | 离线读取本地 PDF / DOCX / MD / HTML / JSON / 图片 |
| `init` | ✅ | ✅ | 生成干净的 Workspace v2 `resume.json` 骨架 |
| `schema` | ✅ | — | 导出权威 `ResumeData` JSON Schema 与字段约定 |
| `validate` | ✅ | ✅ | 只读严格校验 `resume.json`（含 HTML/纯文本字段边界检查） |
| `diagnose` | ✅ | ✅ | 离线运行结构完整度、成果证据、面试风险与岗位匹配诊断 |
| `render` | ✅ | ✅ | 渲染 `.html` / `.png` / `.pdf`（支持 Headless Chrome CDP 与本地 XeLaTeX） |
| `handoff` | ✅ | ✅ | 显式确认后上传临时草稿，返回 `cococv.cn` 60 分钟链接 |
| `assets list / optimize` | ✅ | ✅ | 检索内置 30 公司 Logo + 33 高校校徽，裁剪压缩证件照与自定义 Logo |
| `sync list / pull / push` | ✅ | — | 与网页工作台进行显式单向同步 |
| `skill list / build / path / install / status / uninstall` | ✅ | — | 构建、校验并跨宿主安装/卸载 Agent Skill |

> 所有命令均支持 `--json`，输出单条严格可解析 JSON，并遵循确定性退出码：`0` 成功、`1` 业务/校验/运行错误、`2` 参数用法错误。

### 常用命令速查

#### 1. 骨架、Schema 与校验

```bash
# 生成干净骨架
cococv init -o resume.json --title "后端开发简历" --json

# 导出权威 JSON Schema（含 8 个 HTML 富文本字段与纯文本字段清单）
cococv schema

# 严格校验（不修改原文件；awards[*].description 含 HTML 标签会被拦截）
cococv validate resume.json --json

# 离线诊断（纯标准库即可运行：输出评分、must_fix / should_fix / optional 与面试风险）
cococv diagnose resume.json --json
python3 skills/resume-agent/scripts/cococv_local.py diagnose resume.json --json
```

#### 2. 渲染导出（经典 XeLaTeX 为主 · 本地 HTML 为辅）

```bash
# 主推 1：本机已安装 XeLaTeX 时离线编译经典 LaTeX PDF（内置中文 /ToUnicode CMap，文字 100% 可复制检索）
cococv render resume.json -o resume.pdf --template default --engine latex --png --json

# 主推 2：无本机 XeLaTeX 环境时，经确认一键生成 60 分钟链接去 cococv.cn 云端编译经典 LaTeX PDF
cococv handoff resume.json --ttl-minutes 60 --json

# 辅助 3：纯离线零依赖生成可编辑 HTML，或通过本机 Headless Chrome CDP 导出 A4 PDF + 逐页 PNG
cococv render resume.json -o resume.html --template asu-tech --json
cococv render resume.json -o resume.pdf --template asu-tech --png --dpi 150 --json
```

#### 3. 离线大厂 Logo / 高校校徽与本地图片优化

```bash
# 检索仓库内置 30 枚大厂 Logo 与 33 枚高校校徽
cococv assets list --kind company --query 字节 --json
cococv assets list --kind school --query 清华 --json

# 本地裁剪证件照（3:4 居中裁剪、自动去 EXIF、压缩至 <=720px）
cococv assets optimize ~/Desktop/me.png -o photo.jpg --kind photo --aspect 3:4 --json

# 优化自定义公司/学校 Logo（自动去透明留白）
cococv assets optimize ~/Desktop/logo.png -o custom-logo.png --kind logo --json
```

#### 4. 临时网页接力（`handoff`）与工作台同步（`sync`）

```bash
# 生成 60 分钟临时网页链接，用于浏览器精修或云端 XeLaTeX 编译
cococv handoff resume.json --ttl-minutes 60 --json

# 单向同步已登录工作台（需指定服务地址与会话 Token）
export RESUME_AGENT_API_URL="https://cococv.cn"
export RESUME_AGENT_TOKEN="<your-session-token>"

cococv sync list --json
cococv sync pull <resume_id> -o resume.json --json
cococv sync push resume.json --json
```

---

## 四、隐私边界与常见问题排查

### 隐私与联网边界

- **默认 100% 离线**：`env`、`templates`、`read-source`、`init`、`schema`、`validate`、`assets` 以及默认 `render` 均不产生任何外网请求，简历数据全部保留在你的本机目录。
- **仅三种显式场景会联网**：
  1. 你明确确认执行 `handoff` 生成临时网页链接
  2. 你主动携带凭据执行 `sync`
  3. 你在 `render` 中显式加上 `--online` 拉取外部 URL 图片

### 常见问题（FAQ）

1. **导出 `.pdf` 或 `.png` 时提示找不到 Chrome / Edge 怎么办？**
   - 可通过环境变量手动指定本机浏览器路径：`export CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`。
   - 也可以直接生成 `.html` 后用任意浏览器打开，按 `Cmd/Ctrl + P`（勾选「背景图形」、关闭「页眉和页脚」）存成一页纸矢量 PDF。
2. **为什么默认建议经典 LaTeX（`default`）走云端编译？**
   - XeLaTeX 需要安装数 GB 的 TeX Live / MacTeX 与中文字体包。如果你本机已装好 `cococv` CLI 与 `xelatex`，`cococv_local.py env --json` 会自动返回 `capabilities.local_latex_pdf: true`，届时 Skill 会直接纯本地离线编译。
3. **`validate` 报错 `awards[0].description` 不能包含 HTML 标签怎么办？**
   - `awards[*].description` 与姓名、学校、公司、职位、日期属于纯文本字段，若写入 `<p>` 标签会被 LaTeX 原样印出。请仅在 8 个指定富文本字段中使用 HTML 标签，完整字段规范见 [`skills/resume-agent/references/schema.md`](../skills/resume-agent/references/schema.md)。
4. **贡献者如何修改 Skill 文本或脚本？**
   - 切勿直接手改生成的 `skills/resume-agent/SKILL.md`。请编辑单一真源 [`backend/skill_templates/core/body.md`](../backend/skill_templates/core/body.md)（或 `core/references/diagnosis-and-rewrite.md`、`core/scripts/cococv_local.py`、`backend/agent/application/resume_diagnosis.py`），然后重新构建并跑守门测试：
     ```bash
     cococv skill build --harness universal --layout flat --out skills
     cococv skill build --harness all --out dist/skills
     pytest backend/tests/test_skill_templates.py backend/tests/test_codex_skill.py
     ```
