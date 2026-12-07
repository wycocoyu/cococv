# ============================================================
# Resume-Agent 后端镜像：FastAPI + XeLaTeX 中文简历编译环境
#
# 构建上下文必须是仓库根目录（依赖根目录 requirements.txt、
# latex-resume-template/ 模板与 config.toml）：
#   docker build -f backend/Dockerfile -t resume-agent-backend .
# ============================================================
FROM python:3.12-slim

ARG APT_MIRROR=mirrors.ustc.edu.cn

# 系统依赖说明：
# - texlive-xetex / texlive-lang-chinese / texlive-latex-* / texlive-fonts-* / texlive-plain-generic：
#   XeLaTeX 中文简历 PDF 编译全量环境（含 ulem.sty 等通用排版宏包）
# - fontconfig：中文字体注册与 fc-cache 缓存刷新
# - curl：容器 HEALTHCHECK 探针
# - gcc / g++ / libpq-dev：部分 Python 依赖源码编译 + PostgreSQL 驱动
RUN set -eux; \
    SOURCES_FILE=/etc/apt/sources.list.d/debian.sources; \
    if [ -f "$SOURCES_FILE" ]; then \
        cp "$SOURCES_FILE" "${SOURCES_FILE}.bak"; \
    fi; \
    install_deps() { \
        apt-get update && apt-get install -y --no-install-recommends \
            texlive-xetex \
            texlive-lang-chinese \
            texlive-latex-recommended \
            texlive-latex-extra \
            texlive-fonts-recommended \
            texlive-plain-generic \
            fontconfig \
            curl \
            gcc \
            g++ \
            libpq-dev; \
    }; \
    if [ -n "$APT_MIRROR" ] && [ -f "$SOURCES_FILE" ]; then \
        sed -i "s|deb.debian.org|${APT_MIRROR}|g" "$SOURCES_FILE"; \
    fi; \
    if ! install_deps; then \
        echo "apt mirror ${APT_MIRROR} failed, falling back to mirrors.tuna.tsinghua.edu.cn / deb.debian.org" >&2; \
        if [ -f "${SOURCES_FILE}.bak" ]; then \
            cp "${SOURCES_FILE}.bak" "$SOURCES_FILE"; \
            sed -i "s|deb.debian.org|mirrors.tuna.tsinghua.edu.cn|g" "$SOURCES_FILE"; \
            install_deps || { cp "${SOURCES_FILE}.bak" "$SOURCES_FILE"; install_deps; }; \
        else \
            install_deps; \
        fi; \
    fi; \
    rm -f "${SOURCES_FILE}.bak"; \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1 \
    PORT=9000

# 先装依赖再拷代码，充分利用 Docker 层缓存
COPY requirements.txt ./
ARG PIP_INDEX_URL=https://pypi.tuna.tsinghua.edu.cn/simple
RUN set -eux; \
    pip install --no-cache-dir -i "${PIP_INDEX_URL}" uv || pip install --no-cache-dir uv; \
    uv pip install --system --no-cache --index-url "${PIP_INDEX_URL}" -r requirements.txt \
        || uv pip install --system --no-cache -r requirements.txt

# 后端代码、XeLaTeX 模板（含 fonts/zh_CN-Adobe 中文字体）与模型配置
# （backend/services/zhipu_layout.py 按仓库根相对路径读取 config.toml）
COPY backend/ ./backend/
COPY images/ ./images/
COPY latex-resume-template/ ./latex-resume-template/
COPY config.toml ./config.toml

# 数据与日志持久化目录（docker-compose 挂载卷的目标位置）
RUN mkdir -p /app/data /app/logs

# 刷新字体缓存，注册模板内置中文字体与 TeX Live 西文字体
RUN fc-cache -fv

EXPOSE 9000

HEALTHCHECK --interval=30s --timeout=10s --start-period=90s --retries=5 \
    CMD curl -f http://localhost:9000/api/health || exit 1

CMD ["python", "-m", "uvicorn", "backend.main:app", "--host", "0.0.0.0", "--port", "9000"]
