import { motion, AnimatePresence, useReducedMotion } from 'framer-motion'
import {
  ChevronRight,
  LogIn,
  LogOut,
  Github,
  Bot,
  Sun,
  Moon,
  X,
  FileText,
  Wand2,
  Target,
  BarChart3,
  Download,
  ScanLine,
  Star,
  ArrowUpRight,
  CornerDownLeft,
  Clock,
  Frown,
  Upload,
  Palette,
  LayoutGrid,
} from 'lucide-react'
import { useEffect, useState, useRef } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Avatar } from '@/components/Avatar'
import { BetaBadge } from '@/components/BetaBadge'
import { useAuth } from '@/contexts/AuthContext'
import { useTheme } from '@/hooks/useTheme'
import { canUseAdminFeature, useRuntimeFeatures } from '@/lib/runtimeEnv'
import { setHeroHandoffImages } from '@/lib/heroHandoff'
import { SkinPickerModal } from '@/pages/Workspace/v2/components/SkinPickerModal'

/** 微信 logo（Simple Icons 路径），用于「联系我」——点开是微信二维码。 */
function WechatIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 4.882-1.98 7.32-1.434C20.49 5.7 16.96 2.188 8.691 2.188zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z" />
    </svg>
  )
}

// 刷新时标题/副标题轻微淡入上浮（防 spring 黑框闪烁：走 tween，不用 scale）
const popIn = {
  initial: { opacity: 0, y: 8 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] as const }
}

const REPO_URL = 'https://github.com/wycocoyu/cococv'

// 首屏输入框下方的示例快捷入口：一点即进对话（降低冷启动，并埋「按岗位改一版」的高频钩子）
// 「按 JD 改简历」chip 特殊处理：进对话后打开结构化 JD 优化交互卡（而非发文字给 Agent）
const JD_OPTIMIZE_CHIP = '按目标岗位 JD 帮我改简历'
const HERO_CHIPS = [
  '我是应届生、帮我做一份简历',
  // 暂时下掉这两个入口（前端先不展示），代码保留方便以后恢复
  // JD_OPTIMIZE_CHIP,
  // '帮我把经历写得更专业',
]

// 简历制作核心能力（均为现有产品功能，不含面试类）
const CAPABILITIES = [
  {
    icon: FileText,
    title: '自然语言生成',
    desc: '一句话描述经历、自动生成结构化、可直接编辑的简历。',
    span: 'lg:col-span-3',
    variant: 'command'
  },
  {
    icon: Wand2,
    title: '划词润色改写',
    desc: '选中任意一段、一键润色、量化、换强动词。',
    span: 'lg:col-span-3',
    variant: 'standard'
  },
  {
    icon: Target,
    title: 'JD 岗位匹配',
    desc: '对照目标岗位诊断缺口、缺失关键词可一键融入经历。',
    span: 'lg:col-span-2',
    variant: 'standard'
  },
  {
    icon: ScanLine,
    title: '智能解析导入',
    desc: 'PDF 或文本简历一键解析为可编辑结构。',
    span: 'lg:col-span-2',
    variant: 'standard'
  },
  {
    icon: BarChart3,
    title: '简历质量评分',
    desc: '完整性、表达、匹配度多维打分并给出修改建议。',
    span: 'lg:col-span-2',
    variant: 'standard'
  },
  {
    icon: Download,
    title: '像素级 PDF 导出',
    desc: 'LaTeX 排版引擎、一键导出干净精美的 PDF。',
    span: 'lg:col-span-6',
    variant: 'pdf'
  }
] as const

// 痛点区：说出求职者正在经历的麻烦（对应 Landing"解决我正在烦的问题"这一职）
const PAIN_POINTS = [
  {
    icon: Moon,
    title: '改到半夜还是没底',
    desc: '一句话经历不知道怎么写成简历、反复删改、仍然不确定写得够不够好。'
  },
  {
    icon: Frown,
    title: '投了几十份没回音',
    desc: '不知道简历到底卡在哪、缺了什么关键词、也没人帮你对照岗位诊断。'
  },
  {
    icon: Clock,
    title: '时间全耗在排版上',
    desc: 'Word 调格式、对齐、换字体、真正该打磨的内容反而没精力顾。'
  }
] as const

// 使用流程：输入 -> 处理 -> 得到结果（对应"买时间"链路里的体验环节）
const STEPS = [
  {
    icon: ScanLine,
    title: '输入或导入',
    desc: '一句话描述经历、或上传已有 PDF / 文本简历一键解析为可编辑结构。'
  },
  {
    icon: Wand2,
    title: 'AI 协助打磨',
    desc: '划词润色、按 JD 补缺口、多维评分给建议、对话式改到满意为止。'
  },
  {
    icon: Download,
    title: '导出投递',
    desc: 'LaTeX 排版实时预览、一键导出干净无水印的 A4 PDF、直接投递。'
  }
] as const

// FAQ：解释免费开放、格式、隐私与可靠性，承接页脚法务页
const FAQ_ITEMS: { q: string; a: ReactNode }[] = [
  {
    q: '这个产品收费吗？',
    a: '核心简历编辑、全部模板与 PDF 导出功能均免费使用，且不限制导出次数；AI 对话助手支持站内直接体验，也支持配置自有 API Key。'
  },
  {
    q: '支持导入哪些简历格式？',
    a: '支持 PDF 与纯文本简历，上传后会自动解析为可编辑的结构化内容。'
  },
  {
    q: '我的简历数据安全吗？',
    a: (
      <>
        我们仅在为你提供功能所必需的范围内处理简历数据，具体收集与使用方式见{' '}
        <Link to="/privacy" className="text-brand-deep underline underline-offset-2">
          隐私政策
        </Link>
        。
      </>
    )
  },
  {
    q: 'AI 生成的内容可靠吗？',
    a: (
      <>
        AI 生成的文本与建议仅供参考，可能存在不准确之处，请在采用前自行核对，详见{' '}
        <Link to="/terms" className="text-brand-deep underline underline-offset-2">
          服务条款
        </Link>
        。
      </>
    )
  }
]

/** 顶栏图标按钮：统一尺寸与悬停反馈，避免每个入口各写一套 */
function NavIconButton({
  children,
  label,
  onClick,
  className = '',
}: {
  children: ReactNode
  label: string
  onClick?: () => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label}
      aria-label={label}
      className={`flex h-8 items-center justify-center gap-1.5 rounded-full px-2.5 text-ink-700 transition-colors hover:bg-paper-200/70 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${className}`}
    >
      {children}
    </button>
  )
}

// 自然语言生成卡内的小型"命令条"预览（real component preview，非 fake screenshot）
function CommandBar() {
  const phrases = [
    '一段在字节做推荐算法的实习，整理成简历条目',
    '把大二做的课程设计包装成项目经历',
    '把项目经历按 STAR 法则重写'
  ]
  const [idx, setIdx] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setIdx((i) => (i + 1) % phrases.length), 3200)
    return () => clearInterval(t)
  }, [])
  return (
    <div className="relative mt-5 flex items-center gap-2.5 rounded-xl border border-hairline bg-paper px-3.5 py-2.5">
      <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
      <div className="relative h-5 min-w-0 flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          <motion.span
            key={idx}
            initial={{ y: 12, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -12, opacity: 0 }}
            transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
            className="absolute inset-0 truncate text-[13px] text-ink-700"
          >
            {phrases[idx]}
          </motion.span>
        </AnimatePresence>
      </div>
      <span className="hidden shrink-0 items-center gap-1 rounded-md border border-hairline bg-paper-50 px-1.5 py-0.5 text-[10px] text-ink-400 sm:inline-flex">
        <CornerDownLeft className="h-3 w-3" />
        回车
      </span>
    </div>
  )
}

// PDF 导出卡内的迷你简历预览条（结构化 hairline 简历骨架，非 div fake screenshot）
function PdfPreview() {
  return (
    <div className="mt-5 rounded-xl border border-hairline bg-paper p-4 sm:p-5">
      <div className="grid grid-cols-12 gap-x-4 gap-y-3 text-ink-700">
        <div className="col-span-12 flex items-end justify-between border-b border-hairline pb-3">
          <div>
            <div className="h-3 w-28 rounded-sm bg-ink" />
            <div className="mt-1.5 h-2 w-20 rounded-sm bg-ink-300" />
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-ink-400">
            <span className="inline-block h-1.5 w-1.5 rounded-full bg-brand" />
            A4 · 1 页
          </div>
        </div>
        <div className="col-span-12 mt-1">
          <div className="mb-2 h-1.5 w-12 rounded-sm bg-brand" />
          <div className="space-y-1.5">
            <div className="h-1.5 w-full rounded-sm bg-ink-300/70" />
            <div className="h-1.5 w-[92%] rounded-sm bg-ink-300/70" />
            <div className="h-1.5 w-[78%] rounded-sm bg-ink-300/70" />
          </div>
        </div>
        <div className="col-span-7">
          <div className="mb-2 h-1.5 w-16 rounded-sm bg-brand" />
          <div className="space-y-1.5">
            <div className="h-1.5 w-[88%] rounded-sm bg-ink-300/70" />
            <div className="h-1.5 w-[70%] rounded-sm bg-ink-300/70" />
          </div>
        </div>
        <div className="col-span-5">
          <div className="mb-2 h-1.5 w-12 rounded-sm bg-brand" />
          <div className="flex flex-wrap gap-1">
            <span className="h-3 w-10 rounded-sm bg-ink-300/70" />
            <span className="h-3 w-14 rounded-sm bg-ink-300/70" />
            <span className="h-3 w-8 rounded-sm bg-ink-300/70" />
            <span className="h-3 w-12 rounded-sm bg-ink-300/70" />
          </div>
        </div>
      </div>
    </div>
  )
}

export default function LandingPage() {
  const navigate = useNavigate()
  const { isAuthenticated, user, logout, openModal } = useAuth()
  const { isDark, setTheme } = useTheme()
  const { agentEnabled, authEnabled } = useRuntimeFeatures()
  // 深色模式功能仅管理员可见/可用，其余用户不展示切换入口
  const canUseDarkMode = isAuthenticated && canUseAdminFeature()
  // 皮肤选择框开关(「网站皮肤」按钮点击弹出,复用工作台 SkinPickerModal)
  const [showSkinPicker, setShowSkinPicker] = useState(false)
  const reduceMotion = useReducedMotion()
  const [showLogoutMenu, setShowLogoutMenu] = useState(false)
  const [showWechatCard, setShowWechatCard] = useState(false)
  const [githubStars, setGithubStars] = useState<number | null>(null)
  const [openFaq, setOpenFaq] = useState<number | null>(0)
  const [heroInput, setHeroInput] = useState('')
  const [heroImages, setHeroImages] = useState<File[]>([])
  const logoutMenuRef = useRef<HTMLDivElement>(null)
  const wechatMenuRef = useRef<HTMLDivElement>(null)

  const handleOpenAgent = () => {
    if (!agentEnabled) return
    navigate('/agent/new')
  }

  // 首屏输入即体验：把用户输入（文字 / 粘贴的截图）交给对话页作为第一条。
  // 文字走 sessionStorage、图片走 heroHandoff 内存交接；fromHome 让对话页跳过「加载最近会话」，直接开新对话。
  const startWithText = (text: string) => {
    const trimmed = text.trim()
    if (!trimmed && heroImages.length === 0) return
    if (agentEnabled) {
      if (heroImages.length > 0) {
        setHeroHandoffImages(heroImages.slice(0, 2))
      }
      sessionStorage.setItem('agent_initial_text', trimmed)
      navigate('/agent/new', { state: { fromHome: Date.now() } })
    } else {
      navigate('/create-new')
    }
  }

  const handleHeroSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    startWithText(heroInput)
  }

  // 打开对话内「按 JD 优化简历」交互卡
  const startJdOptimize = () => {
    if (agentEnabled) {
      sessionStorage.setItem('agent_open_jd_card', '1')
      navigate('/agent/new', { state: { fromHome: Date.now() } })
    } else {
      navigate('/create-new')
    }
  }

  // 粘贴截图：从剪贴板取图片文件，挂到 hero（最多 2 张），阻止默认的图片/文件名文本粘贴
  const handleHeroPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData?.items || [])
      .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
      .map((it) => it.getAsFile())
      .filter((f): f is File => !!f)
    if (files.length === 0) return
    e.preventDefault()
    setHeroImages((prev) => [...prev, ...files].slice(0, 2))
  }

  const removeHeroImage = (idx: number) =>
    setHeroImages((prev) => prev.filter((_, i) => i !== idx))

  // 拉取 GitHub star 数（公开 API，无需 token）
  useEffect(() => {
    fetch('https://api.github.com/repos/wycocoyu/cococv')
      .then((res) => res.json())
      .then((data) => {
        if (typeof data.stargazers_count === 'number') setGithubStars(data.stargazers_count)
      })
      .catch(() => {})
  }, [])

  // 点击外部区域关闭下拉菜单
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (logoutMenuRef.current && !logoutMenuRef.current.contains(event.target as Node)) {
        setShowLogoutMenu(false)
      }
      if (wechatMenuRef.current && !wechatMenuRef.current.contains(event.target as Node)) {
        setShowWechatCard(false)
      }
    }

    if (showLogoutMenu || showWechatCard) {
      document.addEventListener('mousedown', handleClickOutside)
      return () => {
        document.removeEventListener('mousedown', handleClickOutside)
      }
    }
  }, [showLogoutMenu, showWechatCard])

  // 进入视口时的轻量上浮（尊重 prefers-reduced-motion）
  const reveal = {
    initial: reduceMotion ? false : { opacity: 0, y: 24 },
    whileInView: { opacity: 1, y: 0 },
    viewport: { once: true, amount: 0.3 },
    transition: { duration: 0.6, ease: [0.16, 1, 0.3, 1] as const }
  }

  return (
    <div className="ed-canvas min-h-screen font-hero text-ink antialiased selection:bg-brand-soft selection:text-ink">
      {/* 顶部导航：半透明毛玻璃 + 发丝下边线，滚动时内容从下方穿过不割裂 */}
      <nav className="fixed left-0 right-0 top-0 z-50 border-b border-hairline/80 bg-paper/80 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between px-6">
          <div
            className="group flex min-w-0 shrink-0 cursor-pointer items-center gap-2.5"
            onClick={() => navigate('/')}
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-ink transition-transform group-hover:scale-105">
              <span className="font-mono text-xs font-black italic text-paper">CV</span>
            </div>
            <span className="text-base font-bold tracking-tight text-ink">CocoCV</span>
            <BetaBadge className="-ml-1 translate-y-[-6px]" />
          </div>

          <div className="flex items-center gap-2">
            {/* 次要工具统一收进一个容器，避免每个入口都像主按钮。胶囊形取自 Anthropic 导航。 */}
            <div className="flex h-9 items-center gap-0.5 rounded-full border border-hairline bg-paper-50/90 p-0.5 shadow-elev-xs">
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden h-8 items-center gap-1.5 rounded-full bg-ink px-2.5 text-paper transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:flex"
                title="在 GitHub 查看项目"
                aria-label={githubStars === null ? '在 GitHub 查看项目' : `在 GitHub 查看项目，${githubStars.toLocaleString()} 个 Star`}
              >
                <Github className="h-4 w-4 shrink-0" />
                {githubStars !== null && (
                  <span className="font-mono text-xs font-semibold tabular-nums tracking-tight">
                    {githubStars.toLocaleString()}
                  </span>
                )}
              </a>
              {canUseDarkMode && (
                <NavIconButton
                  label={isDark ? '切换到浅色模式' : '切换到深色模式'}
                  onClick={() => setTheme(isDark ? 'light' : 'dark')}
                >
                  {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                  <span className="hidden text-xs font-medium lg:inline">{isDark ? '浅色' : '深色'}</span>
                </NavIconButton>
              )}
              <div className="relative hidden md:block" ref={wechatMenuRef}>
                <NavIconButton label="联系我" onClick={() => setShowWechatCard((prev) => !prev)}>
                  <WechatIcon className="h-4 w-4 shrink-0 text-[#07C160]" />
                  <span className="hidden text-xs font-medium lg:inline">联系</span>
                </NavIconButton>
                <AnimatePresence>
                  {showWechatCard && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      transition={{ duration: 0.15 }}
                      className="absolute right-0 top-full z-50 mt-2 w-[220px] overflow-hidden rounded-xl border border-hairline bg-paper-50 shadow-elev-lg"
                    >
                      <div className="border-b border-hairline p-4">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="text-sm font-bold text-ink">联系我</div>
                            <div className="mt-1 text-xs text-ink-500">微信扫码、直接沟通</div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setShowWechatCard(false)}
                            className="rounded p-1 text-ink-400 transition-colors hover:bg-paper-100 hover:text-ink"
                            aria-label="关闭联系卡片"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <div className="p-4">
                        <img
                          src="/contact-wechat-qr.jpg"
                          alt="微信二维码"
                          className="w-full rounded-lg object-cover"
                        />
                        <div className="mt-3 text-center text-[11px] text-ink-400">
                          扫码后备注：简历站
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
              {/* 界面皮肤:点击弹出选择框(Landing 与 Workspace 共用同一 localStorage + <html> data-skin) */}
              <NavIconButton label="选择界面皮肤" onClick={() => setShowSkinPicker(true)}>
                <Palette className="h-4 w-4 shrink-0" />
                <span className="hidden text-xs font-medium lg:inline">皮肤</span>
              </NavIconButton>
              <SkinPickerModal
                open={showSkinPicker}
                onPicked={() => setShowSkinPicker(false)}
                onClose={() => setShowSkinPicker(false)}
              />
              <NavIconButton
                label="浏览 21 套免费简历模板"
                onClick={() => navigate('/templates')}
                className="hidden md:flex"
              >
                <LayoutGrid className="h-4 w-4 shrink-0" />
                <span className="hidden text-xs font-medium lg:inline">模板</span>
              </NavIconButton>
              <NavIconButton
                label="查看更新日志"
                onClick={() => navigate('/changelog')}
                className="hidden md:flex"
              >
                <Clock className="h-4 w-4 shrink-0" />
                <span className="hidden text-xs font-medium lg:inline">更新</span>
              </NavIconButton>
            </div>
            {agentEnabled && (
              <button
                type="button"
                onClick={handleOpenAgent}
                className="hidden h-9 items-center gap-2 rounded-full border border-hairline bg-paper-50 px-3.5 text-sm font-semibold text-ink-700 shadow-elev-xs transition-colors hover:border-paper-300 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:flex"
              >
                <Bot className="h-4 w-4 shrink-0 text-brand" />
                <span>AI 助手</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/my-resumes')}
              className="inline-flex h-9 items-center justify-center gap-2 rounded-full bg-ink px-4 text-sm font-semibold text-paper shadow-elev-xs transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 sm:px-5"
            >
              <FileText className="h-4 w-4 shrink-0" />
              我的简历
            </button>
          </div>
        </div>
      </nav>

      {/* Hero 区域：标题直接落在画布上，不套白盒，让字号与留白自己说话 */}
      <section className="relative px-6 pb-16 pt-28 sm:pt-36">
        <div className="mx-auto max-w-4xl text-center">
          <motion.div {...popIn} className="ed-eyebrow mb-6 justify-center">
            AI Resume Platform
          </motion.div>

          <motion.h1
            {...popIn}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1], delay: 0.08 }}
            className="font-serif text-[2.5rem] font-bold leading-[1.12] tracking-tight text-ink sm:text-6xl lg:text-[4.25rem]"
          >
            帮你把经历聊成
            <span className="ed-mark">一份好简历</span>
          </motion.h1>

          <motion.p
            {...popIn}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1], delay: 0.16 }}
            className="mx-auto mt-6 max-w-xl text-base leading-relaxed text-ink-500 sm:text-lg"
          >
            说一句你的经历、AI 陪你把它理成条理清晰、对得上岗位的简历。
          </motion.p>

          {agentEnabled ? (
            <motion.div
              {...popIn}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1], delay: 0.24 }}
              className="mx-auto mt-10 max-w-3xl"
            >
              <form
                onSubmit={handleHeroSubmit}
                className="relative rounded-2xl border border-hairline bg-paper-50 shadow-elev-md transition-all focus-within:border-brand/60 focus-within:shadow-elev-lg"
              >
                {heroImages.length > 0 && (
                  <div className="flex flex-wrap gap-2 px-4 pt-4">
                    {heroImages.map((file, i) => (
                      <div key={i} className="relative h-16 w-16 overflow-hidden rounded-lg border border-hairline">
                        <img src={URL.createObjectURL(file)} alt="粘贴的简历截图" className="h-full w-full object-cover" />
                        <button
                          type="button"
                          aria-label="移除图片"
                          onClick={() => removeHeroImage(i)}
                          className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-ink text-paper transition-colors hover:bg-red-600"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <textarea
                  value={heroInput}
                  onChange={(e) => setHeroInput(e.target.value)}
                  onPaste={handleHeroPaste}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      startWithText(heroInput)
                    }
                  }}
                  rows={3}
                  placeholder="说说你做过什么，我来帮你写成简历（也可以直接粘贴简历截图）"
                  className="w-full resize-none bg-transparent px-5 py-4 pr-16 text-base text-ink placeholder:text-ink-400 focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="开始"
                  disabled={!heroInput.trim() && heroImages.length === 0}
                  className="absolute bottom-3 right-3 flex h-11 w-11 items-center justify-center rounded-xl bg-ink text-paper transition-all hover:bg-ink-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-25"
                >
                  <ArrowUpRight className="h-5 w-5" strokeWidth={2.5} />
                </button>
              </form>

              <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                {HERO_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => (chip === JD_OPTIMIZE_CHIP ? startJdOptimize() : startWithText(chip))}
                    className="rounded-full border border-hairline bg-paper-50/80 px-3.5 py-1.5 text-xs text-ink-700 transition-all hover:border-paper-300 hover:bg-paper-50 hover:text-ink"
                  >
                    {chip}
                  </button>
                ))}
              </div>

              <div className="mt-8">
                <div className="mb-3 flex items-center justify-center gap-3">
                  <span className="h-px w-8 bg-paper-300" />
                  <span className="text-xs text-ink-400">
                    已有简历？也可以直接开始
                  </span>
                  <span className="h-px w-8 bg-paper-300" />
                </div>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('/create-new')}
                    className="inline-flex h-11 min-w-36 items-center justify-center gap-2 rounded-xl border border-hairline bg-paper-50 px-5 text-sm font-semibold text-ink shadow-elev-xs transition-all hover:border-paper-300 hover:shadow-elev-sm"
                  >
                    <Upload className="h-4 w-4" strokeWidth={2.25} />
                    直接导入
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/my-resumes')}
                    className="inline-flex h-11 min-w-36 items-center justify-center gap-2 rounded-xl border border-hairline bg-paper-50 px-5 text-sm font-semibold text-ink shadow-elev-xs transition-all hover:border-paper-300 hover:shadow-elev-sm"
                  >
                    <FileText className="h-4 w-4" strokeWidth={2.25} />
                    选择已有简历
                  </button>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div
              {...popIn}
              transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1], delay: 0.24 }}
              className="mt-10 flex items-center justify-center"
            >
              <button
                onClick={() => navigate('/create-new')}
                className="inline-flex items-center rounded-xl bg-ink px-7 py-3.5 text-base font-semibold text-paper shadow-elev-md transition-all hover:bg-ink-700 hover:shadow-elev-lg"
              >
                开始创建
                <ChevronRight className="ml-2 h-5 w-5" strokeWidth={2.5} />
              </button>
            </motion.div>
          )}

          <motion.a
            {...popIn}
            transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1], delay: 0.32 }}
            href={REPO_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-6 inline-flex items-center gap-1.5 text-sm text-ink-400 transition-colors hover:text-ink"
          >
            <Star className="h-4 w-4" />
            觉得有用、欢迎在 GitHub 点个 Star
          </motion.a>
        </div>
      </section>

      {/* 痛点区 */}
      <section className="px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-5xl">
          <motion.div {...reveal} className="mb-12 max-w-2xl">
            <div className="ed-eyebrow mb-4">Pain Points</div>
            <h2 className="font-serif text-3xl font-bold tracking-tight text-ink sm:text-4xl">
              写简历的累・你应该最懂
            </h2>
            <p className="mt-4 text-base leading-relaxed text-ink-500">
              不是你不会写，是没人陪你把零散经历理清楚、对着岗位改到位。
            </p>
          </motion.div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {PAIN_POINTS.map((pain, i) => {
              const Icon = pain.icon
              return (
                <motion.div
                  key={pain.title}
                  initial={reduceMotion ? false : { opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.55, delay: i * 0.08, ease: [0.16, 1, 0.3, 1] }}
                  className="ed-card p-6"
                >
                  <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-xl border border-hairline bg-paper-100">
                    <Icon className="h-5 w-5 text-ink-700" />
                  </div>
                  <h3 className="text-base font-bold text-ink">{pain.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-500">{pain.desc}</p>
                </motion.div>
              )
            })}
          </div>
        </div>
      </section>

      {/* 能力区域 - bento 网格 */}
      <section className="px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-5xl">
          <motion.div {...reveal} className="mb-12 max-w-2xl">
            <div className="ed-eyebrow mb-4">Capabilities</div>
            <h2 className="font-serif text-3xl font-bold tracking-tight text-ink sm:text-4xl">
              一份简历・从写到投・都帮你想到了
            </h2>
            <p className="mt-4 text-base leading-relaxed text-ink-500">
              围绕简历制作的全流程能力，每一步都由 AI 协助。
            </p>
          </motion.div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-6">
            {CAPABILITIES.map((cap, i) => {
              const Icon = cap.icon
              const isHero = cap.variant === 'command' || cap.variant === 'pdf'
              return (
                <motion.div
                  key={cap.title}
                  initial={reduceMotion ? false : { opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.55, delay: i * 0.05, ease: [0.16, 1, 0.3, 1] }}
                  className={`${cap.span} ed-card p-6`}
                >
                  <div
                    className={`mb-4 flex h-10 w-10 items-center justify-center rounded-xl ${
                      isHero
                        ? 'bg-ink text-paper'
                        : 'border border-hairline bg-paper-100 text-ink-700'
                    }`}
                  >
                    <Icon className="h-5 w-5" strokeWidth={2.25} />
                  </div>
                  <h3 className="text-base font-bold text-ink">{cap.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-500">{cap.desc}</p>
                  {cap.variant === 'command' && <CommandBar />}
                  {cap.variant === 'pdf' && <PdfPreview />}
                </motion.div>
              )
            })}
          </div>
        </div>
      </section>

      {/* 使用流程区：三步 */}
      <section className="px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-5xl">
          <motion.div {...reveal} className="mb-12 max-w-2xl">
            <div className="ed-eyebrow mb-4">Workflow</div>
            <h2 className="font-serif text-3xl font-bold tracking-tight text-ink sm:text-4xl">
              三步：把零散经历变成能投的简历
            </h2>
            <p className="mt-4 text-base leading-relaxed text-ink-500">
              从输入到导出，全程 AI 协助，不需要排版，不需要纠结措辞。
            </p>
          </motion.div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {STEPS.map((step, i) => {
              const Icon = step.icon
              return (
                <motion.div
                  key={step.title}
                  initial={reduceMotion ? false : { opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.3 }}
                  transition={{ duration: 0.55, delay: i * 0.08, ease: [0.16, 1, 0.3, 1] }}
                  className="ed-card p-6"
                >
                  <div className="mb-5 flex items-start justify-between">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-hairline bg-paper-100">
                      <Icon className="h-5 w-5 text-ink-700" strokeWidth={2.25} />
                    </div>
                    <span className="select-none font-serif text-5xl font-bold leading-none text-paper-300">
                      {i + 1}
                    </span>
                  </div>
                  <h3 className="text-base font-bold text-ink">{step.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-500">{step.desc}</p>
                </motion.div>
              )
            })}
          </div>
        </div>
      </section>

      {/* FAQ 区 */}
      <section className="px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-3xl">
          <motion.div {...reveal} className="mb-12">
            <div className="ed-eyebrow mb-4">FAQ</div>
            <h2 className="font-serif text-3xl font-bold tracking-tight text-ink sm:text-4xl">
              常见问题
            </h2>
          </motion.div>

          <div className="overflow-hidden rounded-2xl border border-hairline bg-paper-50 shadow-elev-sm">
            {FAQ_ITEMS.map((item, i) => {
              const open = openFaq === i
              return (
                <div key={item.q} className="border-b border-hairline last:border-b-0">
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : i)}
                    aria-expanded={open}
                    className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-paper-50"
                  >
                    <span className="text-[15px] font-semibold text-ink sm:text-base">
                      {item.q}
                    </span>
                    <ChevronRight
                      className={`h-5 w-5 shrink-0 text-ink-400 transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
                    />
                  </button>
                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                        className="overflow-hidden"
                      >
                        <p className="px-6 pb-5 text-[15px] leading-relaxed text-ink-500">
                          {item.a}
                        </p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* 结尾 CTA 区块：全页唯一的深色大块，收束视觉并给出明确的下一步 */}
      <section className="px-6 pb-20 sm:pb-28">
        <motion.div
          {...reveal}
          className="mx-auto max-w-5xl overflow-hidden rounded-3xl bg-ink px-6 py-14 text-center shadow-elev-lg sm:px-14 sm:py-20"
        >
          <div className="mb-4 inline-flex items-center gap-2.5 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-400">
            <span className="h-px w-6 bg-ink-400" />
            Ready?
          </div>
          <h2 className="font-serif text-3xl font-bold tracking-tight text-paper sm:text-4xl">
            开始制作你的简历
          </h2>
          <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-ink-300">
            打开就能写，专业排版一键导出。
          </p>
          <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
            <button
              onClick={() => navigate('/create-new')}
              className="inline-flex w-full items-center justify-center rounded-xl bg-paper px-7 py-3.5 text-base font-semibold text-ink transition-all hover:bg-paper-50 sm:w-auto"
            >
              开始创建
              <ChevronRight className="ml-2 h-5 w-5" strokeWidth={2.5} />
            </button>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex w-full items-center justify-center rounded-xl border border-ink-700 px-7 py-3.5 text-base font-semibold text-paper transition-colors hover:border-ink-500 hover:bg-ink-900 sm:w-auto"
            >
              <Github className="mr-2 h-5 w-5" />
              GitHub 点个 Star
            </a>
          </div>
        </motion.div>
      </section>

      {/* 底部信息 */}
      <footer className="border-t border-hairline px-6 py-10">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-ink">
              <span className="font-mono text-[11px] font-black italic text-paper">CV</span>
            </div>
            <span className="text-sm font-bold text-ink">CocoCV</span>
            <BetaBadge className="-ml-0.5 translate-y-[-5px]" />
            <span className="text-sm text-ink-500">公益 AI 简历制作</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            <Link
              to="/terms"
              className="text-sm text-ink-500 transition-colors hover:text-ink"
            >
              服务条款
            </Link>
            <Link
              to="/privacy"
              className="text-sm text-ink-500 transition-colors hover:text-ink"
            >
              隐私政策
            </Link>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm text-ink-500 transition-colors hover:text-ink"
            >
              <Github className="h-4 w-4" />
              开源于 GitHub
            </a>
          </div>
        </div>
        {/* ICP 备案号（工信部合规要求：首页底部展示并链接至备案官网） */}
        <div className="mx-auto mt-4 max-w-5xl text-center sm:text-right">
          <a
            href="https://beian.miit.gov.cn"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-ink-400 transition-colors hover:text-ink"
          >
            粤ICP备2026011127号-2
          </a>
        </div>
      </footer>

      {/* 左下角登录按钮 */}
      {(isAuthenticated || authEnabled) && (
        <motion.div
          ref={logoutMenuRef}
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ delay: 0.5 }}
          className="fixed bottom-6 left-6 z-50"
        >
          {isAuthenticated ? (
            <div className="relative">
              <div
                className="flex cursor-pointer items-center gap-2.5 rounded-full border border-hairline bg-paper-50 py-1.5 pl-2 pr-4 shadow-elev-sm transition-all hover:border-paper-300 hover:shadow-elev-md"
                onClick={() => setShowLogoutMenu(!showLogoutMenu)}
              >
                <Avatar
                  src={user?.image}
                  name={user?.username}
                  email={user?.email}
                  className="h-8 w-8"
                  textClassName="text-sm"
                />
                <span className="max-w-[150px] truncate text-sm font-semibold text-ink">
                  {user?.username || user?.email}
                </span>
              </div>

              {/* 退出按钮下拉菜单 */}
              <AnimatePresence>
                {showLogoutMenu && (
                  <motion.div
                    initial={{ opacity: 0, y: -10, scale: 0.95 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -10, scale: 0.95 }}
                    transition={{ duration: 0.15 }}
                    className="absolute bottom-full left-0 mb-2 min-w-[140px] overflow-hidden rounded-xl border border-hairline bg-paper-50 shadow-elev-lg"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowLogoutMenu(false)
                        logout()
                      }}
                      className="flex w-full items-center justify-center gap-2 whitespace-nowrap px-4 py-2.5 text-sm font-semibold text-red-600 transition-colors hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" />
                      退出登录
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openModal('login')}
              className="flex items-center gap-2.5 rounded-full border border-hairline bg-paper-50 py-1.5 pl-2 pr-5 shadow-elev-sm transition-all hover:border-paper-300 hover:shadow-elev-md"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink">
                <LogIn className="h-4 w-4 text-paper" strokeWidth={2.5} />
              </span>
              <span className="text-sm font-semibold text-ink">登录 / 注册</span>
            </button>
          )}
        </motion.div>
      )}
    </div>
  )
}
