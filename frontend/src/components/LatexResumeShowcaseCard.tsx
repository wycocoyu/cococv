import type { Locale } from '@/lib/i18n'

export type ShowcaseResumeId = 'backend' | 'ai-agent' | 'frontend'

export interface ShowcaseResumeItem {
  id: ShowcaseResumeId
  featured: boolean
  title: string
  sub: string
  name: string
  meta: string
  github: string
  education: {
    badge: string
    badgeBg: string
    badgeColor: string
    school: string
    detail: string
    date: string
  }
  experiences: Array<{
    section?: string
    badge: string
    badgeBg: string
    badgeColor: string
    company: string
    role: string
    date: string
    bullets: Array<{ lead: string; text: string }>
  }>
  project: {
    name: string
    role: string
    date: string
    bullets: Array<{ lead: string; text: string }>
  }
  openSource: {
    repo: string
    role: string
    date: string
    bullets: Array<{ lead: string; pr: string; text: string }>
  }
  skills: Array<{ label: string; text: string }>
}

function GithubMiniIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      className="inline-block h-[10px] w-[10px] shrink-0 align-[-1px] mr-0.5 text-slate-800"
      aria-hidden="true"
    >
      <path d="M12 .3a12 12 0 0 0-3.8 23.4c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.6-4-1.6-.6-1.4-1.3-1.8-1.3-1.8-1.1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1.1 1.8 2.8 1.3 3.5 1 .1-.8.4-1.3.8-1.6-2.7-.3-5.5-1.3-5.5-6 0-1.3.5-2.4 1.2-3.2-.1-.3-.5-1.5.1-3.2 0 0 1-.3 3.3 1.2a11.5 11.5 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.7.2 2.9.1 3.2.8.8 1.2 1.9 1.2 3.2 0 4.6-2.8 5.6-5.5 5.9.4.4.8 1.1.8 2.2v3.3c0 .3.2.7.8.6A12 12 0 0 0 12 .3z" />
    </svg>
  )
}

const SECTION_TITLES: Record<
  Locale,
  {
    edu: string
    intern: string
    work: string
    proj: string
    oss: string
    skills: string
  }
> = {
  zh: {
    edu: '教育背景',
    intern: '实习经历',
    work: '工作与实习经历',
    proj: '代表项目',
    oss: '开源贡献与 PR',
    skills: '专业技能',
  },
  en: {
    edu: 'Education',
    intern: 'Internship Experience',
    work: 'Work & Internship',
    proj: 'Selected Projects',
    oss: 'Open Source & PRs',
    skills: 'Technical Skills',
  },
}

export function getShowcaseResumes(locale: Locale): ShowcaseResumeItem[] {
  if (locale === 'en') {
    return [
      {
        id: 'backend',
        featured: false,
        title: 'Backend Engineer Intern',
        sub: 'Tsinghua · ByteDance & Tencent · TinyKV',
        name: 'Alex Zhang',
        meta: '+1 (415) ***-0000  ·  demo@cococv.cn  ·  Backend Engineer (Go / Java)  ·  Beijing',
        github: 'github.com/wycocoyu',
        education: {
          badge: 'THU',
          badgeBg: '#f3e8ff',
          badgeColor: '#6b21a8',
          school: 'Tsinghua University',
          detail: 'B.S. in Computer Science (GPA 3.85 / 4.0)',
          date: '2022.09 – 2026.06',
        },
        experiences: [
          {
            badge: 'ByteDance',
            badgeBg: '#e0f2fe',
            badgeColor: '#0369a1',
            company: 'ByteDance',
            role: 'Infrastructure · Backend Intern',
            date: '2025.06 – 2025.10',
            bullets: [
              {
                lead: 'API Gateway Refactor:',
                text: 'Rebuilt Go gateway forwarding path with epoll zero-copy & lock-free route cache, cutting peak P99 latency.',
              },
              {
                lead: 'Multi-Tier Cache Shield:',
                text: 'Designed Singleflight + local LRU + Redis three-layer guard to block hot-key thundering-herd spikes.',
              },
              {
                lead: 'Observability & Profiling:',
                text: 'Integrated OpenTelemetry tracing; resolved goroutine leaks and mutex contention, reducing CPU load.',
              },
            ],
          },
          {
            badge: 'Tencent',
            badgeBg: '#dbeafe',
            badgeColor: '#1d4ed8',
            company: 'Tencent Cloud',
            role: 'Object Storage · Backend Intern',
            date: '2025.02 – 2025.05',
            bullets: [
              {
                lead: 'Metadata Sharding:',
                text: 'Refactored Java / RocksDB small-file index with consistent hashing & batched async flush.',
              },
              {
                lead: 'Idempotent Lifecycle:',
                text: 'Rebuilt async expiration tasks with Kafka DLQ & state machine to eliminate duplicate cross-AZ deletes.',
              },
            ],
          },
        ],
        project: {
          name: 'TinyKV Distributed Key-Value Store',
          role: 'Core Developer',
          date: '2024.09 – 2025.01',
          bullets: [
            {
              lead: 'Multi-Raft & Linearizable Reads:',
              text: 'Implemented Multi-Raft state machine, Leader Lease, and ReadIndex in Go with automatic failover.',
            },
            {
              lead: 'MVCC & Streaming Snapshots:',
              text: 'Built MVCC isolation on RocksDB ColumnFamilies with chunked snapshot sync, passing chaos tests.',
            },
          ],
        },
        openSource: {
          repo: 'oceanbase/powercontext',
          role: 'Contributor',
          date: '2025.03 – Present',
          bullets: [
            {
              lead: 'Profile Prompt UI',
              pr: 'PR #2721',
              text: 'Added online viewing & editing for generated Profile prompts in Dashboard.',
            },
            {
              lead: 'Persistent Env Identity',
              pr: 'PR #2939',
              text: 'Ignored transient st_dev drift during persistent env-file verification.',
            },
          ],
        },
        skills: [
          { label: 'Languages:', text: 'Go (GMP, pprof, concurrency), Java (JVM, Spring Boot), C++, Python' },
          { label: 'Infra:', text: 'MySQL, Redis Cluster, Kafka, RocksDB, Docker, Kubernetes, OpenTelemetry' },
        ],
      },
      {
        id: 'ai-agent',
        featured: true,
        title: 'AI Agent / Full-Stack',
        sub: 'PKU · Alibaba & Xiaohongshu · CocoCV',
        name: 'Liam Li',
        meta: '+1 (415) ***-0000  ·  demo@cococv.cn  ·  AI Agent / Full-Stack Engineer  ·  Shanghai',
        github: 'github.com/wycocoyu',
        education: {
          badge: 'PKU',
          badgeBg: '#fee2e2',
          badgeColor: '#991b1b',
          school: 'Peking University',
          detail: 'M.S. in Software Engineering',
          date: '2020.09 – 2023.06',
        },
        experiences: [
          {
            badge: 'Alibaba',
            badgeBg: '#ffedd5',
            badgeColor: '#c2410c',
            company: 'Alibaba Group',
            role: 'Intelligent Engine · Full-Stack Engineer',
            date: '2023.07 – Present',
            bullets: [
              {
                lead: 'Enterprise Agent Studio:',
                text: 'Led React 18 + FastAPI streaming workspace with SSE incremental tool-calls & scoped rollback.',
              },
              {
                lead: 'Hybrid RAG Pipeline:',
                text: 'Built BM25 + dense vector recall with Cross-Encoder reranking and inline source citation checks.',
              },
              {
                lead: 'Multi-Model Routing:',
                text: 'Shipped intent-aware routing and KV-Cache prefix reuse to cut inference spend at scale.',
              },
            ],
          },
          {
            badge: 'RED',
            badgeBg: '#ffe4e6',
            badgeColor: '#be123c',
            company: 'Xiaohongshu',
            role: 'Community Tech · Full-Stack Intern',
            date: '2022.06 – 2022.10',
            bullets: [
              {
                lead: 'Resumable Media Queue:',
                text: 'Rebuilt TypeScript chunked upload queue with resume-on-retry for weak mobile networks.',
              },
            ],
          },
        ],
        project: {
          name: 'CocoCV AI Resume & LaTeX Engine',
          role: 'Core Author',
          date: '2025.01 – Present',
          bullets: [
            {
              lead: 'Single-Coroutine Agent:',
              text: 'Built FastAPI tool chain for drafting, ATS diagnostics, and JSON Patch synced live with XeLaTeX PDF.',
            },
            {
              lead: 'CJK /ToUnicode CMap Fixer:',
              text: 'Dual-layer PyMuPDF + stdlib CMap injection ensuring 100% copyable and searchable PDF text.',
            },
          ],
        },
        openSource: {
          repo: 'oceanbase/powercontext & pi-web',
          role: 'Contributor',
          date: '2025.01 – Present',
          bullets: [
            {
              lead: 'Antigravity Host Plugin',
              pr: 'PR #2876',
              text: 'Added AGY host adapter for seamless cross-client context synchronization.',
            },
            {
              lead: 'Subagent Context Append',
              pr: 'PR #1896',
              text: 'Fixed subagent context loading so appended rules never overwrite base prompts.',
            },
          ],
        },
        skills: [
          { label: 'AI & Agents:', text: 'LLM Orchestration, Function Calling, Hybrid RAG, Prompt Eval, SSE Streaming' },
          { label: 'Full-Stack:', text: 'Python (FastAPI), TypeScript (React 18 / Next.js), PostgreSQL, Redis, Docker' },
        ],
      },
      {
        id: 'frontend',
        featured: false,
        title: 'Frontend / Cross-Platform',
        sub: 'HIT · Meituan & Ant Group · Whiteboard',
        name: 'Evan Wang',
        meta: '+1 (415) ***-0000  ·  demo@cococv.cn  ·  Frontend / Cross-Platform  ·  Hangzhou',
        github: 'github.com/wycocoyu',
        education: {
          badge: 'HIT',
          badgeBg: '#e0e7ff',
          badgeColor: '#3730a3',
          school: 'Harbin Institute of Technology',
          detail: 'B.S. in Software Engineering (GPA 3.82 / 4.0)',
          date: '2022.09 – 2026.06',
        },
        experiences: [
          {
            badge: 'Meituan',
            badgeBg: '#fef3c7',
            badgeColor: '#b45309',
            company: 'Meituan',
            role: 'In-Store Business · Frontend Intern',
            date: '2025.05 – 2025.09',
            bullets: [
              {
                lead: 'Console Performance:',
                text: 'Led virtual scrolling and Web Worker offline indexing, cutting FCP on 50k-row catalogs.',
              },
              {
                lead: 'Micro-Frontend Isolation:',
                text: 'Standardized cross-app event bus & CSS scoping to eliminate style leaks across releases.',
              },
            ],
          },
          {
            badge: 'Ant Group',
            badgeBg: '#dbeafe',
            badgeColor: '#1d4ed8',
            company: 'Ant Group',
            role: 'Experience Tech · Frontend Intern',
            date: '2024.11 – 2025.03',
            bullets: [
              {
                lead: 'Canvas State Engine:',
                text: 'Built immutable Undo/Redo stack with JSON Patch delta persistence to shrink snapshot RAM.',
              },
              {
                lead: 'A11y & Visual CI:',
                text: 'Shipped keyboard navigation, ARIA semantics, and Playwright visual regression checks.',
              },
            ],
          },
        ],
        project: {
          name: 'MotionCanvas Collaborative Whiteboard',
          role: 'Sole Author',
          date: '2024.07 – 2024.12',
          bullets: [
            {
              lead: 'Real-Time CRDT Sync:',
              text: 'Built millisecond state sync and conflict-free offline merges with Yjs + WebSocket.',
            },
            {
              lead: 'Offscreen Canvas2D:',
              text: 'Added quadtree spatial indexing & dirty-rect redraws for smooth 60fps pan/zoom.',
            },
          ],
        },
        openSource: {
          repo: 'wycocoyu/agy-context-dashboard',
          role: 'Maintainer',
          date: '2025.01 – Present',
          bullets: [
            {
              lead: 'Memory Governance',
              pr: 'PR #177',
              text: 'Bounded desktop, IDE, and CLI cache footprints to eliminate GC pauses and DOM leaks.',
            },
            {
              lead: 'Usage Panel UX',
              pr: 'PR #181',
              text: 'Refined tooltip anchoring and collapsible high-density model rows.',
            },
          ],
        },
        skills: [
          { label: 'Core:', text: 'TypeScript, React 18, Next.js, Fiber Architecture, Browser Rendering Pipeline' },
          { label: 'Tooling:', text: 'Vite, Webpack, Canvas2D / WebGL, Playwright, Vitest, Design Systems' },
        ],
      },
    ]
  }

  return [
    {
      id: 'backend',
      featured: false,
      title: '后端开发实习生',
      sub: '清华大学 · 字节跳动 & 腾讯 · TinyKV',
      name: '张同学（后端示例）',
      meta: '138-****-0000  ·  demo@cococv.cn  ·  后端开发工程师（Go / Java）  ·  北京',
      github: 'github.com/wycocoyu',
      education: {
        badge: '清华',
        badgeBg: '#f3e8ff',
        badgeColor: '#6b21a8',
        school: '清华大学',
        detail: '计算机科学与技术 · 本科（GPA X.XX / 4.0）',
        date: '2022.09 - 2026.06',
      },
      experiences: [
        {
          badge: '字节跳动',
          badgeBg: '#e0f2fe',
          badgeColor: '#0369a1',
          company: '字节跳动',
          role: '基础架构部 · 后端开发实习生',
          date: '2025.06 - 2025.10',
          bullets: [
            {
              lead: '微服务网关高并发治理：',
              text: '参与内部 API 网关（Go）核心链路重构，基于 epoll 零拷贝转发与本地无锁路由缓存，显著压降高并发峰值 P99 延迟。',
            },
            {
              lead: '多级缓存防击穿体系：',
              text: '设计 Singleflight + 本地 LRU + Redis 三级防护，有效拦截突发回源流量，保障大促压测期间数据库平稳运行。',
            },
            {
              lead: '可观测性与慢查询定位：',
              text: '接入 OpenTelemetry 全链路追踪与动态采样，排查修复多处 Goroutine 泄漏与隐式锁竞争。',
            },
          ],
        },
        {
          badge: '腾讯',
          badgeBg: '#dbeafe',
          badgeColor: '#1d4ed8',
          company: '腾讯',
          role: '腾讯云存储 · 后端开发实习生',
          date: '2025.02 - 2025.05',
          bullets: [
            {
              lead: '对象存储元数据分片优化：',
              text: '负责海量小文件元数据索引服务（Java / RocksDB）改造，引入一致性哈希分片与批量异步刷盘。',
            },
            {
              lead: '分布式任务幂等与削峰：',
              text: '基于 Kafka 死信队列与状态机重构异步生命周期清理任务，消除跨可用区抖动导致的重复删除。',
            },
          ],
        },
      ],
      project: {
        name: 'TinyKV 分布式键值存储引擎',
        role: '核心开发者',
        date: '2024.09 - 2025.01',
        bullets: [
          {
            lead: 'Raft 共识与强一致读：',
            text: '基于 Go 从零实现 Multi-Raft 状态机、Leader 租约与 ReadIndex，支持线性一致读与自动故障转移。',
          },
          {
            lead: '存储引擎与快照压缩：',
            text: '对接 RocksDB ColumnFamily 实现 MVCC 事务隔离，通过流式快照分块传输缩短扩容耗时。',
          },
        ],
      },
      openSource: {
        repo: 'oceanbase/powercontext',
        role: 'Contributor',
        date: '2025.03 - 至今',
        bullets: [
          {
            lead: 'Profile Prompt 可视化管理',
            pr: 'PR #2721',
            text: '为 Dashboard 新增 Profile 生成 Prompt 的在线查看与编辑能力。',
          },
          {
            lead: '持久化环境身份校验修复',
            pr: 'PR #2939',
            text: '忽略临时设备号 st_dev 漂移对持久化 env-file 身份校验的误判。',
          },
        ],
      },
      skills: [
        { label: '编程语言：', text: 'Go（GMP 调度、pprof 调优）、Java（JVM、Spring Boot）、C++ / Python' },
        { label: '存储与云原生：', text: 'MySQL、Redis 集群、Kafka、RocksDB、Docker、Kubernetes、OpenTelemetry' },
      ],
    },
    {
      id: 'ai-agent',
      featured: true,
      title: 'AI Agent / 全栈工程师',
      sub: '北京大学 · 阿里巴巴 & 小红书 · CocoCV',
      name: '李同学（AI Agent 示例）',
      meta: '139-****-0000  ·  demo@cococv.cn  ·  AI Agent / 全栈开发工程师  ·  上海',
      github: 'github.com/wycocoyu',
      education: {
        badge: '北大',
        badgeBg: '#fee2e2',
        badgeColor: '#991b1b',
        school: '北京大学',
        detail: '软件工程 · 硕士',
        date: '2020.09 - 2023.06',
      },
      experiences: [
        {
          badge: '阿里巴巴',
          badgeBg: '#ffedd5',
          badgeColor: '#c2410c',
          company: '阿里巴巴',
          role: '智能引擎事业部 · 全栈工程师',
          date: '2023.07 - 至今',
          bullets: [
            {
              lead: '企业级 Agent 编排工作台：',
              text: '主导 React 18 + FastAPI 流式对话工作区建设，设计 SSE 增量工具调用协议与局部状态回滚，显著缩短首字延迟。',
            },
            {
              lead: 'Hybrid RAG 检索增强管线：',
              text: '构建 BM25 + 向量双路召回与 Cross-Encoder 重排链路，结合引用原文溯源校验提升知识库准确率。',
            },
            {
              lead: '多模型路由与成本治理：',
              text: '引入语义意图分级路由与 KV-Cache 前缀复用策略，在保证复杂推理质量的前提下有效降低算力开销。',
            },
          ],
        },
        {
          badge: '小红书',
          badgeBg: '#ffe4e6',
          badgeColor: '#be123c',
          company: '小红书',
          role: '社区技术部 · 全栈开发实习生',
          date: '2022.06 - 2022.10',
          bullets: [
            {
              lead: '富文本编辑器与异步上传重构：',
              text: '基于 TypeScript 重构图文混排编辑器分片上传与断点续传队列，显著提升弱网发布稳定性。',
            },
          ],
        },
      ],
      project: {
        name: 'CocoCV 智能简历与 LaTeX 排版引擎',
        role: '核心作者',
        date: '2025.01 - 至今',
        bullets: [
          {
            lead: '进程内单协程 Agent 引擎：',
            text: '基于 FastAPI 实现对话生成、ATS 诊断与 JSON 增量 Patch 工具链，实时联动右侧 XeLaTeX 编译预览。',
          },
          {
            lead: '中文字体 /ToUnicode CMap 修复：',
            text: '内置 PyMuPDF + 纯标准库双层增量 CMap 注入，解决中文 PDF 复制乱码与 ATS 解析失败。',
          },
        ],
      },
      openSource: {
        repo: 'oceanbase/powercontext & pi-web',
        role: 'Contributor',
        date: '2025.01 - 至今',
        bullets: [
          {
            lead: 'Antigravity 宿主插件支持',
            pr: 'PR #2876',
            text: '为 PowerContext 接入 AGY 宿主插件适配，打通跨端上下文同步。',
          },
          {
            lead: 'Subagent 上下文追加修复',
            pr: 'PR #1896',
            text: '修复子 Agent 加载项目上下文文件时覆盖已有指令的问题。',
          },
        ],
      },
      skills: [
        { label: 'AI 与 Agent：', text: 'LLM Agent 编排、Function Calling、Hybrid RAG、Prompt 评测、流式 SSE' },
        { label: '全栈工程：', text: 'Python（FastAPI / SQLAlchemy）、TypeScript（React 18 / Next.js）、PostgreSQL、Redis' },
      ],
    },
    {
      id: 'frontend',
      featured: false,
      title: '前端 / 跨端开发实习生',
      sub: '哈尔滨工业大学 · 美团 & 蚂蚁集团',
      name: '王同学（前端示例）',
      meta: '137-****-0000  ·  demo@cococv.cn  ·  前端 / 跨端开发工程师  ·  杭州',
      github: 'github.com/wycocoyu',
      education: {
        badge: '哈工大',
        badgeBg: '#e0e7ff',
        badgeColor: '#3730a3',
        school: '哈尔滨工业大学',
        detail: '软件工程 · 本科（GPA X.XX / 4.0）',
        date: '2022.09 - 2026.06',
      },
      experiences: [
        {
          badge: '美团',
          badgeBg: '#fef3c7',
          badgeColor: '#b45309',
          company: '美团',
          role: '到店事业群 · 前端开发实习生',
          date: '2025.05 - 2025.09',
          bullets: [
            {
              lead: '商家后台性能与长列表治理：',
              text: '主导虚拟滚动与分包懒加载重构，结合 Web Worker 离线筛选索引，显著缩短首屏 FCP。',
            },
            {
              lead: '微前端沙箱通信改造：',
              text: '梳理跨子应用事件总线与 CSS 隔离策略，消除多业务线并行发布导致的样式污染与内存泄漏。',
            },
          ],
        },
        {
          badge: '蚂蚁集团',
          badgeBg: '#dbeafe',
          badgeColor: '#1d4ed8',
          company: '蚂蚁集团',
          role: '体验技术部 · 前端开发实习生',
          date: '2024.11 - 2025.03',
          bullets: [
            {
              lead: '低代码画布状态引擎：',
              text: '基于不可变数据结构实现画布 Undo/Redo 命令栈与 JSON Patch 增量持久化，大幅降低内存占用。',
            },
            {
              lead: '无障碍与自动化回归：',
              text: '完善核心组件键盘导航与 ARIA 语义，搭建 Playwright 视觉回归流水线拦截样式退化。',
            },
          ],
        },
      ],
      project: {
        name: 'MotionCanvas 轻量级多人协同白板',
        role: '独立开发',
        date: '2024.07 - 2024.12',
        bullets: [
          {
            lead: 'CRDT 实时协同同步：',
            text: '基于 Yjs + WebSocket 实现毫秒级状态同步与离线编辑自动合并，支持多人低延迟光标广播。',
          },
          {
            lead: 'Canvas2D 离屏渲染管线：',
            text: '引入四叉树空间索引与脏矩形局部重绘，保障海量图元缩放平移的 60fps 流畅交互。',
          },
        ],
      },
      openSource: {
        repo: 'wycocoyu/agy-context-dashboard',
        role: 'Author & Maintainer',
        date: '2025.01 - 至今',
        bullets: [
          {
            lead: '全端性能与内存治理',
            pr: 'PR #177',
            text: '收敛桌面端、IDE 与 CLI 缓存上限，降低 GC 抖动、DOM Observer 与无效 I/O 开销。',
          },
          {
            lead: '用量面板交互优化',
            pr: 'PR #181',
            text: '优化柱状图旁 Tooltip 定位与高密度模型行折叠展示，避免视图遮挡。',
          },
        ],
      },
      skills: [
        { label: '前端核心：', text: 'TypeScript、React 18、Next.js、Fiber 调度、Hooks 原理与浏览器渲染管线' },
        { label: '工程与图形：', text: 'Vite / Webpack 构建优化、Canvas2D / WebGL 渲染、Playwright / Vitest 自动化测试' },
      ],
    },
  ]
}

/**
 * 纯 DOM 实时绘制的高保真 XeLaTeX A4 简历纸组件：
 * 中英文实时切换、任意缩放零模糊、改文案无需重新编译 PNG。
 */
export function LatexResumeSheet({
  item,
  locale,
  compact = true,
}: {
  item: ShowcaseResumeItem
  locale: Locale
  compact?: boolean
}) {
  const sec = SECTION_TITLES[locale]

  return (
    <div
      className={`select-none bg-white text-slate-900 font-serif ${
        compact ? 'px-4 py-4 text-[7.6px] leading-[1.36]' : 'px-9 py-8 text-[11.5px] leading-[1.48]'
      }`}
    >
      {/* 居中抬头 */}
      <div className={`text-center ${compact ? 'mb-2' : 'mb-4'}`}>
        <div className={`font-bold tracking-tight text-slate-950 ${compact ? 'text-[13px]' : 'text-[22px]'}`}>
          {item.name}
        </div>
        <div className={`text-slate-600 ${compact ? 'mt-0.5 text-[6.6px]' : 'mt-1 text-[10.5px]'}`}>
          {item.meta}
        </div>
        <div className={`text-slate-700 ${compact ? 'mt-0.5 text-[6.6px]' : 'mt-0.5 text-[10px]'}`}>
          <GithubMiniIcon />
          <span>{item.github}</span>
        </div>
      </div>

      {/* 教育背景 */}
      <div className={compact ? 'mt-1.5' : 'mt-3.5'}>
        <div
          className={`border-b border-slate-900 font-bold uppercase tracking-[0.06em] text-slate-950 ${
            compact ? 'pb-0.5 mb-1 text-[7.6px]' : 'pb-1 mb-2 text-[11.5px]'
          }`}
        >
          {sec.edu}
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div className="min-w-0 truncate">
            <span
              className={`inline-block rounded font-sans font-bold mr-1 ${
                compact ? 'px-1 py-px text-[6px]' : 'px-1.5 py-0.5 text-[9px]'
              }`}
              style={{ backgroundColor: item.education.badgeBg, color: item.education.badgeColor }}
            >
              {item.education.badge}
            </span>
            <strong className="font-bold text-slate-950">{item.education.school}</strong>
            <span className="text-slate-600"> · {item.education.detail}</span>
          </div>
          <span className="shrink-0 tabular-nums text-slate-600">{item.education.date}</span>
        </div>
      </div>

      {/* 实习 / 工作经历 */}
      <div className={compact ? 'mt-2' : 'mt-3.5'}>
        <div
          className={`border-b border-slate-900 font-bold uppercase tracking-[0.06em] text-slate-950 ${
            compact ? 'pb-0.5 mb-1 text-[7.6px]' : 'pb-1 mb-2 text-[11.5px]'
          }`}
        >
          {item.id === 'ai-agent' ? sec.work : sec.intern}
        </div>
        <div className={compact ? 'space-y-1.5' : 'space-y-3'}>
          {item.experiences.map((exp) => (
            <div key={exp.company}>
              <div className="flex items-baseline justify-between gap-2">
                <div className="min-w-0 truncate">
                  <span
                    className={`inline-block rounded font-sans font-bold mr-1 ${
                      compact ? 'px-1 py-px text-[6px]' : 'px-1.5 py-0.5 text-[9px]'
                    }`}
                    style={{ backgroundColor: exp.badgeBg, color: exp.badgeColor }}
                  >
                    {exp.badge}
                  </span>
                  <strong className="font-bold text-slate-950">{exp.company}</strong>
                  <span className="text-slate-600"> · {exp.role}</span>
                </div>
                <span className="shrink-0 tabular-nums text-slate-600">{exp.date}</span>
              </div>
              <ul className={`list-disc ${compact ? 'mt-0.5 pl-3 space-y-0.5' : 'mt-1 pl-4 space-y-1'}`}>
                {exp.bullets.map((b) => (
                  <li key={b.lead} className="text-slate-800">
                    <strong className="font-bold text-slate-950">{b.lead}</strong> {b.text}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      {/* 代表项目 */}
      <div className={compact ? 'mt-2' : 'mt-3.5'}>
        <div
          className={`border-b border-slate-900 font-bold uppercase tracking-[0.06em] text-slate-950 ${
            compact ? 'pb-0.5 mb-1 text-[7.6px]' : 'pb-1 mb-2 text-[11.5px]'
          }`}
        >
          {sec.proj}
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div className="min-w-0 truncate">
            <strong className="font-bold text-slate-950">{item.project.name}</strong>{' '}
            <GithubMiniIcon />
            <span className="text-slate-600"> · {item.project.role}</span>
          </div>
          <span className="shrink-0 tabular-nums text-slate-600">{item.project.date}</span>
        </div>
        <ul className={`list-disc ${compact ? 'mt-0.5 pl-3 space-y-0.5' : 'mt-1 pl-4 space-y-1'}`}>
          {item.project.bullets.map((b) => (
            <li key={b.lead} className="text-slate-800">
              <strong className="font-bold text-slate-950">{b.lead}</strong> {b.text}
            </li>
          ))}
        </ul>
      </div>

      {/* 开源贡献与 PR */}
      <div className={compact ? 'mt-2' : 'mt-3.5'}>
        <div
          className={`border-b border-slate-900 font-bold uppercase tracking-[0.06em] text-slate-950 ${
            compact ? 'pb-0.5 mb-1 text-[7.6px]' : 'pb-1 mb-2 text-[11.5px]'
          }`}
        >
          {sec.oss}
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <div className="min-w-0 truncate">
            <strong className="font-bold text-slate-950">{item.openSource.repo}</strong>
            <span className="text-slate-600"> · {item.openSource.role}</span>
          </div>
          <span className="shrink-0 tabular-nums text-slate-600">{item.openSource.date}</span>
        </div>
        <ul className={`list-disc ${compact ? 'mt-0.5 pl-3 space-y-0.5' : 'mt-1 pl-4 space-y-1'}`}>
          {item.openSource.bullets.map((b) => (
            <li key={b.pr} className="text-slate-800">
              <strong className="font-bold text-slate-950">{b.lead}</strong>{' '}
              <span className="font-sans font-semibold text-[#1d4ed8] underline">({b.pr})</span>{' '}
              {b.text}
            </li>
          ))}
        </ul>
      </div>

      {/* 专业技能 */}
      <div className={compact ? 'mt-2' : 'mt-3.5'}>
        <div
          className={`border-b border-slate-900 font-bold uppercase tracking-[0.06em] text-slate-950 ${
            compact ? 'pb-0.5 mb-1 text-[7.6px]' : 'pb-1 mb-2 text-[11.5px]'
          }`}
        >
          {sec.skills}
        </div>
        <div className={compact ? 'space-y-0.5' : 'space-y-1'}>
          {item.skills.map((s) => (
            <div key={s.label} className="text-slate-800">
              <strong className="font-bold text-slate-950">{s.label}</strong> {s.text}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
