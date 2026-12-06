<div align="center">

<img src="frontend/public/favicon.svg" alt="CocoCV Logo" width="56" height="56" />

# CocoCV

### AI 简历工作室 · 对话成稿、可解释诊断与 XeLaTeX 一页纸高清直出

**免登录免费 · 27 套真实模板 · 本地隐私脱敏 · 无限次 PDF 导出**

**🌐 [cococv.cn](https://cococv.cn)** · **[模板广场](https://cococv.cn/templates)** · **[AI 助手](https://cococv.cn/agent/new)** · **[开发者文档](docs/README.md)**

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

## ✨ 核心亮点

- **免登录 · 零限额 · 隐私优先**：无注册门槛、无限次免费导出 PDF，支持自带 API Key（BYOK）与客户端本地敏感信息自动脱敏
- **XeLaTeX + HTML 双渲染引擎**：服务端 XeLaTeX 精排内置中文 `/ToUnicode` CMap（文字 100% 可复制检索），一键切换 27 套实时 HTML 模板
- **AI 助手左聊右看**：支持一句话从零成稿、PDF/图片解析导入、逐字引用的 ATS 诊断与单条建议一键改写
- **离线内置大厂与高校资产库**：仓库内置 30 枚一线科技公司 Logo 与 33 枚高校校徽，零外部对象存储依赖
- **5 套皮肤与中英双语**：纸白 / 新拟物 / 草稿 / 墨黑 / 极光 5 套皮肤，支持中英自动切换与 10 大板块 + 自定义模块
- **CLI & Agent Skill**：提供 `cococv` / `resume-agent` 命令行，原生适配 Codex、Claude Code、Cursor、OpenCode、Pi、WorkBuddy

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

## 🤖 AI Agent / CLI 本地使用（免登录 · 零 LaTeX 依赖）

| 宿主 | 安装命令 | 触发方式 |
| :--- | :--- | :--- |
| **Codex** | `cococv skill install --harness codex` | 输入 `$resume-agent` |
| **Claude Code** | `cococv skill install --harness claude`（或添加本仓插件市场） | 输入 `/resume-agent` |
| **Cursor / OpenCode / Pi / WorkBuddy** | `cococv skill install --harness all`（或复制 `skills/resume-agent/`） | 直接说「用 resume-agent 做简历」 |

安装后直接对话即可：**本地读档重排**（支持 `.pdf/.docx/.md/.html/.json`/截图）、**从零问答成稿**、**按 JD 改写与同屏选模板**，本地离线直出 `.html` / `.png` / `.pdf`，或用 `cococv handoff` 一键同步到 [cococv.cn](https://cococv.cn) 精修。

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
