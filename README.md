<div align="center">

<img src="frontend/public/favicon.svg" alt="CocoCV Logo" width="56" height="56" />

# CocoCV

### AI 简历工作室 · 本地 Skill 成稿、离线诊断与 XeLaTeX 一页纸高清直出

**免登录免费 · 27 套真实模板 · 本地隐私脱敏 · 无限次 PDF 导出**

**🌐 [cococv.cn](https://cococv.cn)** · **[模板广场](https://cococv.cn/templates)** · **[AI 助手](https://cococv.cn/agent/new)** · **[Skills & CLI 指南](docs/skills-and-cli.md)** · **[开发者文档](docs/README.md)**

<p>
  <a href="https://cococv.cn"><img src="https://img.shields.io/badge/Live_Studio-cococv.cn-2563EB?style=for-the-badge" alt="Live Studio" /></a>
  <a href="https://github.com/wycocoyu/cococv/stargazers"><img src="https://img.shields.io/github/stars/wycocoyu/cococv?style=for-the-badge&color=F59E0B" alt="GitHub Stars" /></a>
  <img src="https://img.shields.io/badge/Release-v3.15.0-10B981?style=for-the-badge" alt="Release v3.15.0" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-0F172A?style=for-the-badge" alt="MIT License" /></a>
</p>

<br/>

<a href="https://cococv.cn">
  <img src="docs/readme/home.png" alt="CocoCV AI Resume Studio" width="96%" />
</a>

</div>

---

## 🎬 40 秒实拍：在 Codex 桌面端用 Skill 生成经典 XeLaTeX 简历

https://github.com/user-attachments/assets/4422d417-f957-4c53-acce-8214cd19273f

> 实拍流程：模板广场复制经典 LaTeX 口令 → Codex 桌面端本地直读 PDF（自动匹配北大校徽与阿里/小红书 Logo、缺项标 `【待补】`）→ 确认上云 60 分钟链接直出高清 XeLaTeX 并在双栏工作台精调 → 同时保留纯离线本地 HTML / 21 套画廊辅助能力（完整安装与命令见 [**Skills & CLI 指南**](docs/skills-and-cli.md)）

---

## ✨ 核心亮点

- **Skill-First · CLI & Agent Skill**：优先在本地 AI 宿主使用宿主无关的 `skills/resume-agent/`（纯标准库脚本，仅需 Python 3.10+），也提供 `cococv` / `resume-agent` 命令行，适配 Codex、Claude Code、Cursor、OpenCode、Antigravity、Pi、WorkBuddy（详见 [Skills & CLI 指南](docs/skills-and-cli.md)）
- **免登录 · 零限额 · 隐私优先**：无注册门槛、无限次免费导出 PDF，支持自带 API Key（BYOK）与客户端本地敏感信息自动脱敏
- **XeLaTeX + HTML 双渲染引擎**：服务端 XeLaTeX 精排内置中文 `/ToUnicode` CMap（文字 100% 可复制检索），一键切换 27 套实时 HTML 模板
- **可选网页 AI 助手左聊右看**：没有本地 AI 宿主也能免登录开始，支持一句话从零成稿、PDF/图片解析导入、逐字引用的 ATS 诊断与单条建议一键改写
- **离线内置大厂与高校资产库**：仓库内置 30 枚一线科技公司 Logo 与 33 枚高校校徽，零外部对象存储依赖
- **5 套皮肤与中英双语**：纸白 / 新拟物 / 草稿 / 墨黑 / 极光 5 套皮肤，支持中英自动切换与 10 大板块 + 自定义模块

---

## 🏆 XeLaTeX 一页纸真实编译成品

> 服务端 **XeLaTeX + CTeX** 原生编译直出：自动嵌入高校校徽与公司 Logo、`\faGithub` 图标与可点击 PR 链接，中文可复制可检索。

<table>
<tr>
<td width="33.3%" align="center" valign="top">
  <b>1. 后端开发实习生</b><br/>
  <sub>清华 · 字节 & 腾讯 · TinyKV · PR</sub><br/><br/>
  <a href="docs/readme/latex-example-backend.png"><img src="docs/readme/latex-example-backend.png" alt="后端开发实习生 LaTeX 示例简历" /></a><br/>
  <sub><a href="docs/readme/examples/backend-intern.json">JSON</a> · <a href="docs/readme/latex-example-backend-en.png">EN PNG</a> · <a href="docs/readme/examples/backend-intern-en.json">EN JSON</a></sub>
</td>
<td width="33.3%" align="center" valign="top">
  <b>2. AI Agent / 全栈工程师</b><br/>
  <sub>北大 · 阿里 & 小红书 · CocoCV · PR</sub><br/><br/>
  <a href="docs/readme/latex-example-ai-agent.png"><img src="docs/readme/latex-example-ai-agent.png" alt="AI Agent 全栈工程师 LaTeX 示例简历" /></a><br/>
  <sub><a href="docs/readme/examples/ai-agent-fullstack.json">JSON</a> · <a href="docs/readme/latex-example-ai-agent-en.png">EN PNG</a> · <a href="docs/readme/examples/ai-agent-fullstack-en.json">EN JSON</a></sub>
</td>
<td width="33.3%" align="center" valign="top">
  <b>3. 前端 / 跨端开发实习生</b><br/>
  <sub>哈工大 · 美团 & 蚂蚁 · 协同白板 · PR</sub><br/><br/>
  <a href="docs/readme/latex-example-frontend.png"><img src="docs/readme/latex-example-frontend.png" alt="前端开发实习生 LaTeX 示例简历" /></a><br/>
  <sub><a href="docs/readme/examples/frontend-intern.json">JSON</a> · <a href="docs/readme/latex-example-frontend-en.png">EN PNG</a> · <a href="docs/readme/examples/frontend-intern-en.json">EN JSON</a></sub>
</td>
</tr>
</table>

<details>
<summary>🌐 展开查看英文版 XeLaTeX 真实编译成品（3 Real English Outputs）</summary>
<br/>
<table>
<tr>
<td width="33.3%" align="center" valign="top">
  <b>Backend Intern (EN)</b><br/><br/>
  <a href="docs/readme/latex-example-backend-en.png"><img src="docs/readme/latex-example-backend-en.png" alt="Backend Engineer Intern English LaTeX Resume" /></a>
</td>
<td width="33.3%" align="center" valign="top">
  <b>AI Agent / Full-Stack (EN)</b><br/><br/>
  <a href="docs/readme/latex-example-ai-agent-en.png"><img src="docs/readme/latex-example-ai-agent-en.png" alt="AI Agent Full-Stack English LaTeX Resume" /></a>
</td>
<td width="33.3%" align="center" valign="top">
  <b>Frontend Intern (EN)</b><br/><br/>
  <a href="docs/readme/latex-example-frontend-en.png"><img src="docs/readme/latex-example-frontend-en.png" alt="Frontend Intern English LaTeX Resume" /></a>
</td>
</tr>
</table>
</details>

---

## 📸 界面实拍（`v3.15.0`）

<table>
<tr>
<td width="50%" valign="top">
  <b>双栏编辑工作区（LaTeX / HTML 双引擎切换）</b><br/><br/>
  <a href="docs/readme/workspace.png"><img src="docs/readme/workspace.png" alt="CocoCV 双栏编辑工作区" /></a>
</td>
<td width="50%" valign="top">
  <b>免登录 AI 助手（免费体验 + 自带 API Key）</b><br/><br/>
  <a href="docs/readme/agent-chat.png"><img src="docs/readme/agent-chat.png" alt="CocoCV AI 助手" /></a>
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <b>公开模板广场（27 套真实模板 · 支持 JSON 试套）</b><br/><br/>
  <a href="docs/readme/templates.png"><img src="docs/readme/templates.png" alt="CocoCV 模板广场" /></a>
</td>
<td width="50%" valign="top">
  <b>27 套真实模板全景总览</b><br/><br/>
  <a href="docs/readme/template-overview.png"><img src="docs/readme/template-overview.png" alt="CocoCV 27 套模板全景总览" /></a>
</td>
</tr>
</table>

---

## 🧩 官方 Agent Skills & CLI（`skills/resume-agent/` · 免登录零依赖）

推荐从 **Skill-First v2** 开始：在熟悉的本地 AI 宿主中加载宿主无关的 `skills/resume-agent/`，无需登录或 `pip install`，仅需 Python 3.10+ 即可运行内置纯标准库脚本 `cococv_local.py`。仓库另提供 `.codex-plugin/`、`.claude-plugin/` 插件清单。

**主流程：本地 AI 宿主 + Skill 整理材料 → `validate` 校验与离线 `diagnose` → 明确同意后 `handoff` 生成 60 分钟云端链接 → 可视化工作台（Visual Workspace）精调与导出。** 主推经典 **XeLaTeX** 高清一页纸，云端编译无需本机安装 TeX Live，也保留本地 HTML 离线路线。

> 📖 **详细安装教程、4 大实战场景与完整命令速查**：请查看 [**Agent Skills & CLI 完整使用指南 (`docs/skills-and-cli.md`)**](docs/skills-and-cli.md)

| 宿主 | 免装 CLI 快速启用（推荐） | CLI 托管安装（需先 `pip install`） | 触发方式 |
| :--- | :--- | :--- | :--- |
| **Codex（CLI / Desktop）** | 复制 `skills/resume-agent/` 到 `~/.codex/skills/`（或加载 `.codex-plugin/`） | `cococv skill install --harness codex` | 输入 `$resume-agent` |
| **Claude Code** | 复制 `skills/resume-agent/` 到 `~/.claude/skills/`（或添加 `.claude-plugin/`） | `cococv skill install --harness claude` | 直接说「用 resume-agent 做简历」 |
| **Pi / WorkBuddy** | 复制到 `~/.pi/agent/skills/` 或 `~/.codebuddy/skills/` | `cococv skill install --harness pi\|workbuddy` | `/skill:resume-agent` 或对话触发 |
| **Cursor / OpenCode / Antigravity** | 复制 `skills/resume-agent/` 到 `~/.agents/skills/` | `cococv skill install --harness universal` | 直接说「用 resume-agent 做简历」 |

- **本地直读，省云端 OCR**：直接给本地 `.pdf / .docx / .md / .html / .json` 或截图路径，由宿主模型解析整理，自动匹配 30 枚大厂 Logo 与 33 枚高校校徽。没有现成简历也会分轮问答引导成稿
- **只读 Git 掘金**：先确认本人 Git 姓名或邮箱，再用 `git log --author` 筛选真实提交，结合源码与设计文档提炼项目亮点，不把同事或上游框架的贡献算到本人名下
- **离线诊断与零编造改写**：`diagnose` 纯标准库离线输出结构评分、分级问题与面试风险，配套 [诊断与改写准则](skills/resume-agent/references/diagnosis-and-rewrite.md)。缺失数据统一标 `【待补】` 追问核实，认可真实定性成果，不编造指标或承诺录用
- **经典 XeLaTeX 为主 + 本地 HTML 为辅**：经明确确认，通过 60 分钟专属链接直通 [cococv.cn](https://cococv.cn) 云端编译与双栏工作台。本机已有完整 CLI、XeLaTeX 及所需依赖和字体时可离线编译，支持自动发现常见 TinyTeX 路径，但不会安装 TeX。也可离线生成 20 套 HTML 与同屏对比画廊，配合本机 Chrome / Edge 导出 PDF
- **ASu 字号与预览/导出一致**：HTML 引擎支持 `--font-size` / `--section-title-size`，工作台可调全局及分模块字号，模块覆盖优先，预览与导出沿用同一套排版设置
- **模板中心口令联动**：在 [cococv.cn/templates](https://cococv.cn/templates) 选中经典 LaTeX 或任意 ASu 模板点「复制口令」发给 Agent 即可直接套用

本地工作流不产生额外 CocoCV API 费用，宿主模型仍按其订阅或 API 定价计费。脚本离线不代表宿主模型离线，材料是否发送给模型服务由宿主配置决定。

---

## 🧠 自研简历优化 Agent（Pi-Core · 可选网页入口）

没有本地 AI 宿主，或想直接在网页里开始？可选产品内自研的**简历生成、诊断与精修流式 Agent（Pi-Core）**，免登录即可在 [**cococv.cn/agent/new**](https://cococv.cn/agent/new) 左聊右看使用：

- **专职工具链闭环**：串联 **读档解析（`cv_reader`）→ 可解释诊断与 JD / ATS 对齐（`cv_analyzer`）→ 结构化建议卡片（`cv_suggestions`）→ 精准局部改写（`cv_editor`）**，每条建议支持独立点击「帮我改这条」或弹窗补齐缺失的真实业务指标，绝不整篇重写丢失细节
- **左聊右看实时预览**：Agent 每次增删改直接同步驱动右侧简历渲染，改完一键导入双栏工作区继续精调版式
- **免登录 · BYOK · 隐私脱敏**：支持直接免费体验或填入自有 API Key（BYOK），对话历史存留在本地浏览器；开启隐私模式后，发给大模型前会自动匿名化姓名、手机号、邮箱与证件号，返回后再于本地无感还原

---

## 🚀 快速部署

### Docker 一键启动（内置 XeLaTeX 中文环境）

```bash
git clone https://github.com/wycocoyu/cococv.git && cd cococv
cp .env.example .env   # 填入 DEEPSEEK_API_KEY / ZHIPU_API_KEY / JWT_SECRET_KEY
docker compose up -d --build
```

启动后访问前端 `http://localhost`、后端 `http://localhost:9000`、离线接口看板 `http://localhost:9000/api/docs`（数据持久化于 `./data` 与 `./logs`；需多用户认证加 `--profile auth`；宿主机蓝绿发布见 [deploy/README.md](deploy/README.md)）。

<details>
<summary>💻 本地前后端开发启动（Python 3.12+ & Node 18+）</summary>

```bash
pip install uv && uv pip install -r requirements.txt
cd frontend && npm install && cd ..
cp .env.example .env

# 启动后端（端口 9000）
python -m uvicorn backend.main:app --host 127.0.0.1 --port 9000

# 另起终端启动前端（端口 5173）
cd frontend && npm run dev
```

</details>

---

## ⭐ Star History

<div align="center">
  <img src="docs/readme/star-history.svg" alt="Star History" width="80%" />
</div>

<p align="center">
  欢迎通过 <a href="https://github.com/wycocoyu/cococv/issues">Issues</a> / <a href="https://github.com/wycocoyu/cococv/pulls">PRs</a> 参与贡献 · 更多开发细节见 <a href="docs/README.md">docs/README.md</a> · 基于 <a href="LICENSE">MIT License</a> 开源
</p>
