<div align="center">

<img src="frontend/public/favicon.svg" alt="CocoCV Logo" width="58" height="58" />

# CocoCV

### AI-Native Resume Studio · 对话成稿、可解释诊断与出版级 XeLaTeX 一页纸排版

**免登录免费使用 · 27 套真实模板 · 本地隐私脱敏 · 无限次高清 PDF 导出**

**🌐 在线工作室：[https://cococv.cn](https://cococv.cn)** · **[模板广场](https://cococv.cn/templates)** · **[AI 助手](https://cococv.cn/agent/new)** · **[开发者文档](docs/README.md)**

<p>
  <a href="https://cococv.cn"><img src="https://img.shields.io/badge/Live_Studio-cococv.cn-2563EB?style=for-the-badge" alt="Live Studio" /></a>
  <a href="https://github.com/wycocoyu/cococv/stargazers"><img src="https://img.shields.io/github/stars/wycocoyu/cococv?style=for-the-badge&color=F59E0B" alt="GitHub Stars" /></a>
  <img src="https://img.shields.io/badge/Release-v3.15.0-10B981?style=for-the-badge" alt="Release v3.15.0" />
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-0F172A?style=for-the-badge" alt="MIT License" /></a>
</p>

<p>
  <img src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white" alt="React 18" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white" alt="FastAPI" />
  <img src="https://img.shields.io/badge/Python-3.12+-3776AB?logo=python&logoColor=white" alt="Python 3.12+" />
  <img src="https://img.shields.io/badge/XeLaTeX-CTeX-008080?logo=latex&logoColor=white" alt="XeLaTeX" />
  <img src="https://img.shields.io/badge/DeepSeek_&_GLM--OCR-4D6BFE" alt="DeepSeek and GLM-OCR" />
</p>

<br/>

<a href="https://cococv.cn">
  <img src="docs/readme/home.png" alt="CocoCV AI Resume Studio Homepage" width="96%" />
</a>

</div>

---

## ✨ 为什么选择 CocoCV

**CocoCV（原 Resume-Agent）** 是一个面向工程师与求职者打造的**全栈 AI 简历工作室**。它将「**自然语言对话成稿 / 多模态 PDF 与图片导入 → 逐字引用的可解释 ATS 诊断 → 增量式定向改写 → 双引擎实时排版与出版级 XeLaTeX PDF 导出**」打通为一条无摩擦闭环，让你专注于打磨经历本身，而非在深夜反复对抗 Word 边距与乱码。

| 能力维度 | 工程级特性说明 |
| :--- | :--- |
| 🛡️ **免登录 · 零限额 · 隐私优先** | 全面取消 PDF 导出次数限制与付费套餐；无需注册即可在浏览器本地编辑、试套模板并使用免登录 **BYOK（自带 API Key）** AI 助手；内置客户端本地隐私脱敏引擎，发送给大模型前自动匿名化姓名、手机号、邮箱与证件号并在本地无感还原 |
| 📄 **出版级双引擎渲染（XeLaTeX + 实时 HTML）** | 服务端 **XeLaTeX + CTeX** 原生编译并注入双层中文字体 `/ToUnicode` CMap（导出 PDF 中文 100% 可复制、可被 ATS 检索）；配合跨 Worker L1/L2 磁盘缓存与 `.fmt` 预编译，线上实测多图标冷编译 **`1.04s`**、缓存命中 **`0.3ms`**；可一键切换即时 HTML 预览与 **27 套真实模板** |
| 💬 **进程内 Pi-Core 智能体协同** | 单协程线性事件流驱动的进程内 Agent 运行时，支持一句话从零成稿、PDF/截图版面解析（`glm-ocr` + `glm-4.6v`）、对照岗位 JD 输出可解释诊断报告与 ATS 清单，并支持单条建议一键「帮我改这条」与业务指标缺口弹窗补齐 |
| 🏢 **仓库内置离线品牌资产库** | 彻底移除外部 COS 运行时依赖，仓库直接内置 **30 枚一线科技企业 Logo** 与 **33 枚知名高校校徽**，自动随教育与实习经历排版嵌入，并支持本地照片裁剪与零外网离线渲染 |
| 🎨 **Editorial 视觉体系与 5 套皮肤** | 全新工作室级界面语言，内置 **5 套校准皮肤**（纸白 `Paper` / 新拟物 `Neo` / 草稿 `Draft` / 墨黑 `Ink` / 极光 `Aurora`）、中英双语自动识别切换、可拖拽 10 大简历板块 + 自定义模块与分模块样式/字号/配色覆盖 |
| 🔌 **双 CLI 入口 + 全生态 Agent Skill** | 提供 `cococv` / `resume-agent` 双命令行入口，原生适配 **Codex、Claude Code、Cursor、OpenCode、Pi、WorkBuddy**；即使本机未安装 XeLaTeX，也可零依赖本地导出自包含 HTML、逐页 PNG 与高保真 PDF |

---

## 🏆 出版级 XeLaTeX 一页纸真实编译成品

> 以下示例均由 CocoCV 服务端 **XeLaTeX + CTeX** 真实编译直出（非前端截图伪造）：自动挂载**高校校徽与大厂 Logo**、GitHub 图标（`\faGithub`）、可点击开源仓库与 **PR 链接**，技能栏标准无序列表对齐，文字 100% 可复制检索。

<table>
<tr>
<td width="33.3%" align="center" valign="top">
  <b>1. 后端开发实习生（校招示例）</b><br/>
  <sub>清华大学 · 字节跳动 & 腾讯 · TinyKV · <code>oceanbase/powercontext</code> PR</sub><br/><br/>
  <a href="docs/readme/latex-example-backend.png"><img src="docs/readme/latex-example-backend.png" alt="后端开发实习生 LaTeX 示例简历" /></a><br/>
  <sub><a href="docs/readme/examples/backend-intern.json">中文 JSON</a> · <a href="docs/readme/latex-example-backend-en.png">English PNG</a> · <a href="docs/readme/examples/backend-intern-en.json">EN JSON</a></sub>
</td>
<td width="33.3%" align="center" valign="top">
  <b>2. AI Agent / 全栈工程师（示例）</b><br/>
  <sub>北京大学 · 阿里巴巴 & 小红书 · CocoCV · <code>powercontext</code> / <code>pi-web</code> PR</sub><br/><br/>
  <a href="docs/readme/latex-example-ai-agent.png"><img src="docs/readme/latex-example-ai-agent.png" alt="AI Agent 全栈工程师 LaTeX 示例简历" /></a><br/>
  <sub><a href="docs/readme/examples/ai-agent-fullstack.json">中文 JSON</a> · <a href="docs/readme/latex-example-ai-agent-en.png">English PNG</a> · <a href="docs/readme/examples/ai-agent-fullstack-en.json">EN JSON</a></sub>
</td>
<td width="33.3%" align="center" valign="top">
  <b>3. 前端 / 跨端开发实习生（示例）</b><br/>
  <sub>哈尔滨工业大学 · 美团 & 蚂蚁集团 · 协同白板 · <code>agy-context-dashboard</code> PR</sub><br/><br/>
  <a href="docs/readme/latex-example-frontend.png"><img src="docs/readme/latex-example-frontend.png" alt="前端开发实习生 LaTeX 示例简历" /></a><br/>
  <sub><a href="docs/readme/examples/frontend-intern.json">中文 JSON</a> · <a href="docs/readme/latex-example-frontend-en.png">English PNG</a> · <a href="docs/readme/examples/frontend-intern-en.json">EN JSON</a></sub>
</td>
</tr>
</table>

<details>
<summary>🌐 展开查看英文版 XeLaTeX 真实编译成品（3 Real English XeLaTeX Outputs）</summary>
<br/>
<table>
<tr>
<td width="33.3%" align="center" valign="top">
  <b>Backend Engineer Intern (EN)</b><br/><br/>
  <a href="docs/readme/latex-example-backend-en.png"><img src="docs/readme/latex-example-backend-en.png" alt="Backend Engineer Intern English LaTeX Resume" /></a>
</td>
<td width="33.3%" align="center" valign="top">
  <b>AI Agent / Full-Stack (EN)</b><br/><br/>
  <a href="docs/readme/latex-example-ai-agent-en.png"><img src="docs/readme/latex-example-ai-agent-en.png" alt="AI Agent Full-Stack English LaTeX Resume" /></a>
</td>
<td width="33.3%" align="center" valign="top">
  <b>Frontend / Cross-Platform (EN)</b><br/><br/>
  <a href="docs/readme/latex-example-frontend-en.png"><img src="docs/readme/latex-example-frontend-en.png" alt="Frontend Intern English LaTeX Resume" /></a>
</td>
</tr>
</table>
</details>

---

## 📸 核心工作室界面实拍（`v3.15.0`）

<table>
<tr>
<td width="50%" valign="top">
  <b>1. 双栏可视化编辑工作区（LaTeX / HTML 双引擎实时切换）</b><br/>
  <sub>左侧 10 大可拖拽板块与自定义模块，右侧实时预览内置大厂与高校 Logo 的高清版面，支持分模块字号、配色与边距微调</sub><br/><br/>
  <a href="docs/readme/workspace.png"><img src="docs/readme/workspace.png" alt="CocoCV 双栏可视化编辑工作区" /></a>
</td>
<td width="50%" valign="top">
  <b>2. 免登录 AI 简历助手（Pi-Core + BYOK）</b><br/>
  <sub>零注册开箱即用，支持对话从零生成、上传 PDF/Word 拆解与本地历史会话管理，可随时填入自有 API Key</sub><br/><br/>
  <a href="docs/readme/agent-chat.png"><img src="docs/readme/agent-chat.png" alt="CocoCV 免登录 AI 助手" /></a>
</td>
</tr>
<tr>
<td width="50%" valign="top">
  <b>3. 公开模板广场（27 套真实工作台模板）</b><br/>
  <sub>覆盖 Classic LaTeX、7 套经典实时 HTML 模板与 19 套高密度 ASu 极客系列，支持导入 <code>resume.json</code> 实时试套或一键复制 Agent 口令</sub><br/><br/>
  <a href="docs/readme/templates.png"><img src="docs/readme/templates.png" alt="CocoCV 27 套公开模板广场" /></a>
</td>
<td width="50%" valign="top">
  <b>4. 27 套真实模板全景矩阵</b><br/>
  <sub>单栏优先推荐、双栏与双页清晰分区，所有 HTML 与 ASu 系列均支持本地 CLI 离线秒出 PDF 与分页 PNG</sub><br/><br/>
  <a href="docs/readme/template-overview.png"><img src="docs/readme/template-overview.png" alt="CocoCV 27 套模板全景矩阵" /></a>
</td>
</tr>
</table>

---

## 🤖 CLI 与 AI Agent Skill（免登录 · 零 LaTeX 依赖）

习惯留在终端或编码助手里工作？把 **CocoCV Skill** 直接装进你的 **Codex、Claude Code** 或其他 Agent，全程本地运行、**无需登录账号、无需安装 XeLaTeX**（仅需 Python 3.10+），即可通过对话读写本地简历并导出 `.html`、`.png` 预览图或 `.pdf`。

### 1. 一键安装到你的 Agent

| 客户端 | 安装方式 | 触发方式 |
| :--- | :--- | :--- |
| **Codex（CLI / Desktop）** | 克隆仓库后运行 `cococv skill install --harness codex`（或安装根目录 `.codex-plugin/` 插件，或软链 `skills/resume-agent/` 至 `~/.codex/skills/resume-agent`） | 对话中输入 `$resume-agent` |
| **Claude Code** | 在 Claude Code 中添加本仓库插件市场（内置 `.claude-plugin/marketplace.json`），或运行 `cococv skill install --harness claude` | 对话中输入 `/resume-agent` |
| **Cursor / OpenCode / Pi / WorkBuddy** | 运行 `cococv skill install --harness pi`（或 `workbuddy` / `all`），或直接复制 `skills/resume-agent/` 到对应宿主 `skills/` 目录 | 自然语言提及「用 resume-agent 做简历」 |

> 💡 `cococv` 与 `resume-agent` 两个 CLI 别名能力完全一致，运行 `cococv skill status` 即可查看本机全部宿主的挂载状态。

### 2. 自然语言工作流示例

- **本地文件直接精修**：*「用 `$resume-agent` 帮我重新排版 `~/Desktop/我的简历.pdf`（支持 `.pdf` / `.docx` / `.md` / `.html` / `.json` / 截图）」* — 本地脚本自动解析原文、标注缺失项为 `【待补】`，绝不编造经历。
- **从零对话成稿**：*「用 `$resume-agent` 帮我写一份 Go 后端实习简历」* — 分轮只问 2～3 个关键问题，逐步补齐量化指标与项目架构亮点。
- **按 JD 改写与同屏选模板**：*「用 `$resume-agent` 对照这份 JD 优化 `resume.json` 并生成模板对比画廊」* — 自动生成单文件 `template-gallery.html` 实景比对，按需导出：
  - `-o resume.html`：零依赖自包含可编辑 HTML，浏览器直开即打
  - `-o resume.png`：逐页 PNG 预览图，便于核对页数与防溢出
  - `-o resume.pdf --png`：自动调用本机 Chrome 或 XeLaTeX 离线直出
  - `cococv handoff resume.json`：按需生成 60 分钟临时链接一键导入 [cococv.cn](https://cococv.cn) 可视化微调

---

## 🏗️ 系统架构与线上实测性能

> 📚 完整前端双栏架构、Agent SSE 流式协议、数据库 Schema、领域术语表与 ADR 决策记录请参阅 [**开发者文档中心 (`docs/README.md`)**](docs/README.md)。

| 层级 / 目录 | 核心技术栈 | 职责与亮点 |
| :--- | :--- | :--- |
| `frontend/` | React 18 · TypeScript · Vite 5 · Tailwind CSS | Editorial 5 皮肤设计系统、中英双语、双栏工作区、BYOK AI 助手、27 套实时模板与客户端隐私脱敏 |
| `backend/` | FastAPI · Python 3.12+ · SQLAlchemy · PyMuPDF | 业务 API、进程内 **Pi-Core** 单协程 Agent 引擎、L1/L2 跨进程 PDF 缓存、并发信号量与 SSRF 防护 |
| `web/` | Next.js 16 · BetterAuth · PostgreSQL | 统一身份认证网关（线上多用户登录态共享，本地单机运行完全可选） |
| `images/` | 30 公司 Logo + 33 高校校徽 | 仓库内置离线品牌资产包，零外部对象存储依赖 |
| **渲染引擎** | XeLaTeX + CTeX · Headless Chrome / HTML | 服务端双层 `/ToUnicode` CMap 注入 + `.fmt` 预编译加速；前端即时 HTML 渲染与智能一页自适应 |
| **运维交付** | Host PM2 + Nginx 蓝绿部署（`deploy/README.md`） | 零中断双槽位切流、`/api/health/ready` 探活门禁、秒级一键 `rollback` 与离线自托管 `/api/docs` 看板 |

### 生产环境编译基准（`v3.15.0` · `https://cococv.cn` · 2026-12-05 实测）

| 场景（`POST /api/pdf/render`） | 服务端耗时（`X-Render-Time`） | 缓存状态 | 说明 |
| :--- | :--- | :--- | :--- |
| 3 图标真实简历冷编译（校徽 + 2 大厂 Logo） | **`1.044s`** | `MISS` | 单页 `212.9 KB` 有效 PDF，中文 100% 可复制检索 |
| 连续同载荷复测（双 Worker 线上） | **`0.2ms – 0.4ms`** | `HIT`（L1/L2） | 跨 Worker 零重复冷编译 |
| 纯文本简历冷编译 | **`1.223s`** | `MISS` | 单页 `166.0 KB` 有效 PDF |

---

## 🚀 本地快速启动

### 1. 环境准备

- **Python** `3.12+`（推荐 [`uv`](https://github.com/astral-sh/uv)）与 **Node.js** `18+`
- **XeLaTeX**（仅服务端本地编译 LaTeX PDF 时需要；使用 HTML 模板或云端渲染可不装）
  - macOS：[MacTeX](https://www.tug.org/mactex/)
  - Ubuntu / Debian：`sudo apt install texlive-xetex texlive-lang-chinese fonts-noto-cjk`

### 2. 安装依赖与配置环境变量

```bash
git clone https://github.com/wycocoyu/cococv.git
cd cococv
pip install uv
uv pip install -r requirements.txt
cd frontend && npm install && cd ..
cp .env.example .env
```

在 `.env` 中填入密钥（也可先启动服务，打开 `http://localhost:5173/settings` 在可视化凭据面板中保存并一键测速，支持多 Worker 零重启热更新）：

```ini
DEEPSEEK_API_KEY=sk-xxxxxxxxxxxxxxxxxxxxxxxx
ZHIPU_API_KEY=xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx.xxxxxxxxxxxxxxxx
JWT_SECRET_KEY=replace-with-any-random-string
```

| 变量名 | 级别 | 用途说明 |
| :--- | :--- | :--- |
| `DEEPSEEK_API_KEY` | 必填 | 以 `sk-` 开头；驱动 AI 对话、可解释诊断与结构化改写（[DeepSeek 开放平台](https://platform.deepseek.com/api_keys)） |
| `ZHIPU_API_KEY` | 推荐 | 格式 `id.secret`；驱动 PDF / 图片简历版面识别（`glm-ocr`），单份成本约 `¥0.001`（[智谱开放平台](https://open.bigmodel.cn/usercenter/apikeys)） |
| `JWT_SECRET_KEY` | 必填 | 本地会话签名密钥，任意随机字符串即可 |

> 💡 数据库默认使用本地 SQLite 开箱即用；如需切换 PostgreSQL，在 `.env` 开启 `USE_POSTGRESQL=true` 与 `POSTGRESQL_URL`。

### 3. 启动服务与验证

```bash
# 终端 1：启动后端 API 与进程内 Pi-Core Agent（端口 9000）
python -m uvicorn backend.main:app --host 127.0.0.1 --port 9000

# 终端 2：启动前端工作室（端口 5173）
cd frontend && npm run dev
```

| 服务 | 本地地址 |
| :--- | :--- |
| 🖥️ **前端工作室** | http://localhost:5173 |
| ⚙️ **后端 API** | http://127.0.0.1:9000 |
| 📖 **离线 API 看板（Scalar / Swagger）** | http://127.0.0.1:9000/api/docs |

运行质量门禁：

```bash
cd frontend && npm test -- --run && npm run build
python -m pytest backend/tests/ -q
```

---

## 🐳 Docker 一键容器化部署

> 镜像内置完整 XeLaTeX 中文编译环境与中文字体，无需在宿主机手动配置 TeX Live。

```bash
cp .env.example .env
# 填入 DEEPSEEK_API_KEY / ZHIPU_API_KEY / JWT_SECRET_KEY
docker compose up -d --build
```

- **前端应用**：`http://localhost`（内置 Nginx `/api/` 反向代理与 SSE 流式透传）
- **后端 API & 文档看板**：`http://localhost:9000` / `http://localhost:9000/api/docs`
- **持久化目录**：`./data`（SQLite 数据库）与 `./logs`（前后端与编译日志）
- **可选多用户认证栈（Next.js BetterAuth + PostgreSQL）**：`docker compose --profile auth up -d --build`（需在 `.env` 补齐 `FASTAPI_INTERNAL_AUTH_SECRET` 与 `BETTER_AUTH_SECRET`）
- **生产宿主机零中断蓝绿部署**：参见 [deploy/README.md](deploy/README.md)（`./scripts/deploy-blue-green.sh deploy` / `rollback`）

---

## ⭐ Star History

<div align="center">
  <img src="docs/readme/star-history.svg" alt="Star History" width="85%" />
</div>

## 🤝 参与贡献

欢迎通过 [Issues](https://github.com/wycocoyu/cococv/issues) 反馈建议或提交 [Pull Requests](https://github.com/wycocoyu/cococv/pulls)。如果 CocoCV 帮你在求职季省下了调格式的时间，欢迎点亮右上角 ⭐ **Star** 支持！

## 📄 开源许可

本项目基于 [MIT License](LICENSE) 开源。
