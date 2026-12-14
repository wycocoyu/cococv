# CocoCV Agent Skills & CLI 完整使用指南

> Skill-First v2：在 Codex、Claude Code、Cursor、OpenCode、Antigravity、Pi、WorkBuddy 等本地 AI 宿主中加载宿主无关的 `skills/resume-agent/`，先整理材料、`validate` 校验与离线 `diagnose`，明确同意后再用 60 分钟 `handoff` 链接进入可视化工作台（Visual Workspace）精调导出。也可通过 `cococv` / `resume-agent` 命令行完成自动化校验、离线渲染与云端同步。

## 实战演示（Codex 桌面端 · XeLaTeX 为主 / HTML 为辅）

https://github.com/user-attachments/assets/4422d417-f957-4c53-acce-8214cd19273f

> 完整演示：模板广场复制经典 LaTeX 口令 → Codex 桌面端本地直读 PDF（自动配校徽与大厂 Logo、缺项标 `【待补】`）→ 确认上云 60 分钟链接直出高清 XeLaTeX 并在双栏工作台精排 → 同时保留纯离线本地 HTML / 画廊辅助能力

---

## 30 秒选路线

| 路线 | 适合人群 | 所需环境 | 解锁能力 |
| :--- | :--- | :--- | :--- |
| **路线 A：只装 Agent Skill（推荐）** | 想在 AI 对话里直接导入旧简历、问答成稿并主出经典 XeLaTeX PDF | **仅需 Python 3.10+**（脚本零依赖，无需 `pip install`、无需本地装 TeX Live、无需登录） | 本地直读 PDF/Word/MD/HTML/截图、只读 Git 掘金、离线校验与诊断、自动配大厂 Logo 与高校校徽、缺项标 `【待补】`，确认后 60 分钟链接直出云端 **XeLaTeX** 高清一页纸，并附带 20 套本地 HTML 离线辅助 |
| **路线 B：安装完整 `cococv` CLI** | 开发者、CI/自动化脚本、希望本机离线编译 XeLaTeX 或同步云端工作台 | Python 3.10+ + `pip/uv`（可选本机 XeLaTeX） | 包含路线 A 全部能力，额外提供本机离线 `xelatex` 编译、`schema`、`sync`（工作台拉取/推送）以及 `skill` 多宿主托管安装 |

没有本地 AI 宿主时，可选免登录的 [网页 AI 助手（Pi-Core）](https://cococv.cn/agent/new)，再进入工作台调整版式。本地 Skill 工作流不产生额外 CocoCV API 费用，宿主模型仍按其订阅或 API 定价计费。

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

安装完成后，可使用 5 个适配目标：宿主无关的 `universal`，以及 `codex`、`claude`、`pi`、`workbuddy` 四个专用适配器。Cursor / OpenCode / Antigravity 等通用宿主直接使用 `universal`，无需借用 Codex 适配器改路径。

| 用途 | 命令 | 默认位置 / 产物 |
| :--- | :--- | :--- |
| 用户级通用安装 | `cococv skill install --harness universal` | `~/.agents/skills/resume-agent` |
| 项目级通用安装 | `cococv skill install --harness universal --scope project` | `.agents/skills/resume-agent` |
| 构建通用版 | `cococv skill build --harness universal` | `dist/skills/universal/resume-agent/` |
| 更新仓库通用包 | `cococv skill build --harness universal --layout flat --out skills` | `skills/resume-agent/` |

`build` 默认使用 `--harness all --layout nested --out dist/skills`，产物为 `<out>/<harness>/resume-agent/`。当前 `skill list` 与 `--harness all` 只覆盖四个专用适配器，通用版需显式指定 `--harness universal`。`--path` 可指定完整目标目录，但不能与 `--harness all` 同用。

```bash
# 查看专用宿主适配器与默认探测路径
cococv skill list

# 先预览通用安装计划（不写盘）
cococv skill install --harness universal --dry-run

# 安装到指定宿主，或一次安装四个专用适配器
cococv skill install --harness codex
cococv skill install --harness all

# 检查已安装 Skill 的版本与文件漂移状态（只读）
cococv skill status

# 安全卸载（自动保留用户手动改过的文件）
cococv skill uninstall --harness codex
```

---

## 二、4 个高频实战场景（XeLaTeX 主推 · HTML 辅助）

### 场景 1（核心主推）：本地直读旧简历 → 经典 XeLaTeX 一页纸高清出稿

普通电脑通常没有安装数 GB 的 TeX Live 环境。CocoCV Skill 把「本地隐私解析」和「云端 XeLaTeX 精排」接成顺滑闭环：

1. 直接在对话里发本地旧简历路径（PDF / Word / Markdown / HTML / 截图），Agent 静默调用 `cococv_local.py read-source` 离线提取文字（macOS 无 PyMuPDF 时也会无弹窗逐页转图），用宿主模型完成解析、匹配大厂 Logo 与高校校徽，缺数据统一标 `【待补】`，省掉网站云端 OCR
2. 在本地运行 `validate` 与纯标准库离线 `diagnose`，结合内置的 [诊断与改写准则](../skills/resume-agent/references/diagnosis-and-rewrite.md) 检查证据缺口。校验通过后，Agent 停下来征求你的明确同意，绝不擅自上传
3. 回复 **「确认上云」** 后，后台调用 `handoff` 生成一条 60 分钟专属链接，点开 [**cococv.cn**](https://cococv.cn) 即可一键编译并下载带校徽、大厂 Logo 与中文可复制检索的 **经典 XeLaTeX 高清 PDF**，也能免登录存到网页双栏可视化工作台继续微调（若本机已装好完整 `cococv` CLI、XeLaTeX 及所需依赖和字体，也可直接离线编译）

```text
用 $resume-agent 按模板 default 做一份简历，读取我本地的 ~/Downloads/我的旧简历.pdf，自动匹配校徽和大厂 Logo，缺失指标标【待补】绝不编造，整理好后给我生成 60 分钟链接去 CocoCV 编译经典 LaTeX PDF。
```

### 场景 2：没有现成简历，分轮问答与本地代码仓掘金成稿

不知道怎么写简历时，直接说从零开始。Agent 每轮最多追问 3 个关键问题，也支持只读扫描本机 Git 仓库的 `README`、核心模块与设计文档。先确认你的 Git 姓名或邮箱，再用 `git log --author="<姓名或邮箱>" --no-merges --stat -n 50` 筛选本人提交，不把同事或上游框架的贡献算到你名下。

扫描不修改文件、不切分支、不提交，也不运行未知构建脚本。项目描述遵循内置 [诊断与改写准则](../skills/resume-agent/references/diagnosis-and-rewrite.md)，保留真实技术取舍与可核验成果，缺失的线上指标标 `【待补】`，绝不推算或编造：

```text
用 $resume-agent 从零开始帮我做一份 AI Agent / 全栈工程师单页简历（经典 LaTeX 版式），我把本地代码仓库路径和几段零散笔记发你，只读提炼我的真实提交贡献，缺失数据标【待补】。
```

### 场景 3：网页模板中心「复制口令」一键联动

1. 打开公开模板广场 [**cococv.cn/templates**](https://cococv.cn/templates)（免登录预览全部 27 套真实样式）
2. 首推选中 **Classic LaTeX (`default`)**（或任意 ASu HTML 模板），点击 **「复制口令」**（例如 `用 $resume-agent 按模板 default 做一份简历`）
3. 粘贴回 Codex / Claude Code / Cursor 即可直接套用

### 场景 4（纯离线辅助）：完全不上云，用本地 HTML 模板秒出与 21 套画廊对比

如果不想把资料上传 CocoCV，或想先比较多种版式，可切到本地 HTML 辅助路线。渲染脚本只需 Python 3.10+，PDF / PNG 导出另需本机 Chrome / Edge。渲染可以离线，但 AI 对话是否向模型服务发送材料仍由宿主配置决定：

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
| `handoff` | ✅ | ✅ | 显式确认后上传临时草稿，返回 `cococv.cn` 60 分钟链接；重复执行自动原位更新同一链接并续期 |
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

# 离线诊断（不调用模型，脚本仅需标准库：输出评分、分级问题与面试风险）
cococv diagnose resume.json --json
python3 skills/resume-agent/scripts/cococv_local.py diagnose resume.json --json
```

`diagnose` 只读输出确定性基线（`must_fix` / `should_fix` / `optional`），不自动改写简历。评分仅作材料完整性与表达匹配度参考，不代表初筛通过率或录用承诺。宿主按随包提供的 [`references/diagnosis-and-rewrite.md`](../skills/resume-agent/references/diagnosis-and-rewrite.md) 继续核实与改写，认可真实定性成果，缺失指标标 `【待补】`。

#### 2. 渲染导出（经典 XeLaTeX 为主 · 本地 HTML 为辅）

```bash
# 主推 1：本机已安装 XeLaTeX 时离线编译经典 LaTeX PDF（内置中文 /ToUnicode CMap，文字 100% 可复制检索）
cococv render resume.json -o resume.pdf --template default --engine latex --png --json

# 主推 2：无本机 XeLaTeX 环境时，经确认一键生成 60 分钟链接去 cococv.cn 云端编译经典 LaTeX PDF
cococv handoff resume.json --ttl-minutes 60 --json

# 辅助 3：纯离线零依赖生成可编辑 HTML，或通过本机 Headless Chrome CDP 导出 A4 PDF + 逐页 PNG
cococv render resume.json -o resume.html --template asu-tech --json
cococv render resume.json -o resume.pdf --template asu-tech --png --dpi 150 --json

# HTML / ASu 字号覆盖：完整 CLI 与零依赖脚本使用相同参数（二选一）
cococv render resume.json -o resume-sized.html --template asu-tech --font-size 14px --section-title-size 12pt --json
python3 skills/resume-agent/scripts/cococv_local.py render resume.json -o resume-sized.html --template asu-tech --font-size 14px --section-title-size 12pt --json
```

- `--font-size` 设置全局正文字号，`--section-title-size` 设置全局模块标题字号（不是姓名）。裸数字按 px 解释，也接受 `px` / `pt`，`1pt = 4/3px`，必须是正数且有限，非法值会报错。
- 两个参数仅适用于 **HTML 引擎**（含 HTML 引擎的 PDF / PNG 导出），LaTeX 引擎会拒绝，不能用来覆盖 `latexFontSize`。
- 覆盖只作用于内存副本，输入 JSON 不变。`--font-size` 优先于已有全局正文设置，`globalSettings.sectionStyles` 中的分模块字号仍优先于全局参数。
- 可视化工作台提供全局与分模块字号控制，ASu 预览与导出沿用相同设置和优先级，完整字段约定见 [Schema 中的 HTML / ASu typography](../skills/resume-agent/references/schema.md#html--asu-typography)。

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

# 迭代修改后再次执行：自动原位刷新同一条链接并续期，浏览器只需刷新原标签页
cococv handoff resume.json --json

# 需要另开一条全新链接时强制新建（例如分享给不同人）
cococv handoff resume.json --new --json

# 也可显式指定要原位更新的链接与创建方持有的写凭证
cococv handoff resume.json --share-id <share_id> --write-token <write_token> --json
```

`handoff` 首次创建后会把 `share_id` / `write_token` 记录在简历 JSON 旁边的 `<文件名>.handoff.json` 本地状态文件（权限 `0600`）中：再次执行时默认原位更新同一链接并续期；链接在服务端过期被清理后，下一次执行会自动重建新链接并更新状态文件。完整 CLI 与零依赖脚本 `cococv_local.py` 行为一致。

```bash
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

- **CLI / 脚本操作默认离线**：`env`、`templates`、`read-source`、`init`、`schema`（完整 CLI）、`validate`、`diagnose`、`assets` 以及默认 `render` 均不主动发起外网请求，文件处理与诊断在本机完成。
- **工具的显式联网场景**：
  1. 你明确确认执行 `handoff` 上传临时草稿，生成 60 分钟网页链接
  2. 你主动携带凭据执行 `sync`
  3. 你在 `render` 中显式加上 `--online` 拉取外部 URL 图片
- **宿主模型另算**：上述离线边界针对 CLI / 脚本，不保证整个 AI 对话离线。宿主可能将读取的简历、代码或诊断结果发往其模型服务，受其配置、隐私政策与模型定价约束。不额外产生 CocoCV API 费用，不等于宿主模型免费或不联网。

### 常见问题（FAQ）

1. **导出 `.pdf` 或 `.png` 时提示找不到 Chrome / Edge 怎么办？**
   - 可通过环境变量手动指定本机浏览器路径：`export CHROME_BIN="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"`。
   - 也可以直接生成 `.html` 后用任意浏览器打开，按 `Cmd/Ctrl + P`（勾选「背景图形」、关闭「页眉和页脚」）存成一页纸矢量 PDF。
2. **为什么默认建议经典 LaTeX（`default`）走云端编译？TinyTeX 能用吗？**
   - 本地 LaTeX 仍需要完整 `cococv` CLI、XeLaTeX 及模板所需宏包和中文字体。`cococv_local.py env --json` 会探测环境变量、PATH 与常见 TeX 路径，包括 macOS 的 `~/Library/TinyTeX/bin/universal-darwin/xelatex` 和 `x86_64-darwin/xelatex`，**只发现已有安装，不会自动安装 TeX 或补齐宏包、字体**。
   - 同时找到 CLI 与 XeLaTeX 时，`capabilities.local_latex_pdf` 为 `true`，但不代表模板依赖和字体已齐全。缺少本地环境时，可在明确同意后走 60 分钟云端链接，或使用离线 HTML。
3. **`validate` 报错 `awards[0].description` 不能包含 HTML 标签怎么办？**
   - `awards[*].description` 与姓名、学校、公司、职位、日期属于纯文本字段，若写入 `<p>` 标签会被 LaTeX 原样印出。请仅在 8 个指定富文本字段中使用 HTML 标签，完整字段规范见 [`skills/resume-agent/references/schema.md`](../skills/resume-agent/references/schema.md)。
4. **贡献者如何修改 Skill 文本或脚本？**
   - 切勿直接手改生成的 `skills/resume-agent/SKILL.md`。请编辑单一真源 [`backend/skill_templates/core/body.md`](../backend/skill_templates/core/body.md)（或 `core/references/diagnosis-and-rewrite.md`、`core/scripts/cococv_local.py`、`backend/agent/application/resume_diagnosis.py`），然后重新构建并跑守门测试：
     ```bash
     cococv skill build --harness universal --layout flat --out skills
     cococv skill build --harness all --out dist/skills
     pytest backend/tests/test_skill_templates.py backend/tests/test_codex_skill.py
     ```
