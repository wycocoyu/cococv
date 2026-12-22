import { AnimatePresence, motion, useReducedMotion, useScroll, useSpring, useTransform } from 'framer-motion'
import {
  LogIn,
  LogOut,
  Github,
  Sun,
  Moon,
  X,
  FileText,
  Upload,
  Palette,
  LayoutGrid,
  ArrowRight,
  ArrowUp,
  Plus,
  Sparkles,
  Target,
  Wand2,
  Terminal,
  Copy,
  Check,
  PlayCircle,
} from 'lucide-react'
import { useEffect, useState, useRef, useMemo } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Avatar } from '@/components/Avatar'
import { BrandLogo } from '@/components/BrandLogo'
import { AiSparkIcon, MyResumesIcon } from '@/components/icons/NavIcons'
import { LanguageToggle } from '@/components/LanguageSwitch'
import { TemplateThumbnail } from '@/pages/Builder/components/TemplateSelector'
import { useLocale } from '@/contexts/LocaleContext'
import type { DictKey } from '@/i18n/dict'
import { useAuth } from '@/contexts/AuthContext'
import { useTheme } from '@/hooks/useTheme'
import { canUseAdminFeature, useRuntimeFeatures } from '@/lib/runtimeEnv'
import { setHeroHandoffImages } from '@/lib/heroHandoff'
import { SkinPickerModal } from '@/pages/Workspace/v2/components/SkinPickerModal'

/** 微信 logo（Simple Icons 路径），用于「联系我」——点开是微信二维码。 */
function WechatIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 4.882-1.98 7.32-1.434C20.49 5.7 16.96 2.188 8.691 2.188zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .436-.04l2.202 1.256a.295.295 0 0 0 .171.054c.16 0 .29-.132.29-.295 0-.072-.029-.143-.048-.213l-.39-1.48a.59.59 0 0 1 .213-.665c1.831-1.347 3.002-3.338 3.002-5.55 0-4.054-3.891-7.342-8.691-7.342z" />
    </svg>
  )
}

const REPO_URL = 'https://github.com/wycocoyu/cococv'
const SKILL_GUIDE_URL = `${REPO_URL}#readme`
// 40 秒 Codex 桌面端实拍：读本地仓 → 云端 XeLaTeX → 原位更新分享链接
// 直放同源副本（user-attachments 外链仅在 GitHub 页内动态签发 300s JWT，跨站直连 404，只作回退链接）
const SKILL_DEMO_VIDEO_URL = '/videos/skill-demo.mp4'
const SKILL_DEMO_VIDEO_GITHUB_URL = 'https://github.com/user-attachments/assets/4422d417-f957-4c53-acce-8214cd19273f'

// 印刷编辑部统一缓动曲线：起手利落、落位克制，无廉价弹跳
const EDITORIAL_EASE = [0.22, 1, 0.36, 1] as const
const SCROLL_VIEWPORT = { once: true, amount: 0.12 } as const

function scrollReveal(reduceMotion: boolean | null, delay = 0, y = 22) {
  if (reduceMotion) return {}
  return {
    initial: { opacity: 0, y },
    whileInView: { opacity: 1, y: 0 },
    viewport: SCROLL_VIEWPORT,
    transition: { duration: 0.58, delay, ease: EDITORIAL_EASE },
  }
}

function ruleReveal(reduceMotion: boolean | null, delay = 0) {
  if (reduceMotion) return {}
  return {
    initial: { scaleX: 0 },
    whileInView: { scaleX: 1 },
    viewport: SCROLL_VIEWPORT,
    transition: { duration: 0.75, delay, ease: EDITORIAL_EASE },
  }
}

// 首屏输入框下方的示例快捷入口：一点即进对话（降低冷启动）
// 「按 JD 改简历」chip 特殊处理：进对话后打开结构化 JD 优化交互卡（而非发文字给 Agent）
const JD_OPTIMIZE_CHIP = '按目标岗位 JD 帮我改简历'

/** 顶栏图标按钮 */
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
      className={`flex h-8 items-center justify-center gap-1.5 px-2 text-ink-500 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand ${className}`}
    >
      {children}
    </button>
  )
}

const SKILL_HOSTS = [
  { id: 'universal', directory: '~/.agents/skills' },
  { id: 'claude', directory: '~/.claude/skills' },
  { id: 'codex', directory: '~/.codex/skills' },
  { id: 'cli', directory: null },
] as const

function SkillCopyButton({ text, label }: { text: string; label: string }) {
  const { t } = useLocale()
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    if (status !== 'copied') return
    const timer = window.setTimeout(() => setStatus('idle'), 2000)
    return () => window.clearTimeout(timer)
  }, [status])

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text)
      setStatus('copied')
      return
    } catch {
      const focused = document.activeElement as HTMLElement | null
      const textarea = document.createElement('textarea')
      textarea.value = text
      textarea.style.position = 'fixed'
      textarea.style.left = '-9999px'
      document.body.appendChild(textarea)
      try {
        textarea.select()
        setStatus(document.execCommand('copy') ? 'copied' : 'failed')
      } catch {
        setStatus('failed')
      } finally {
        textarea.remove()
        focused?.focus({ preventScroll: true })
      }
    }
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={copy}
        aria-label={label}
        className="inline-flex items-center gap-2 border border-hairline bg-paper-50 px-3 py-2 font-mono text-xs font-medium text-ink transition-colors hover:border-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand neo:border-black"
      >
        {status === 'copied' ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : <Copy aria-hidden="true" className="h-3.5 w-3.5" />}
        <span aria-live="polite">{status === 'copied' ? t('skills.copied') : label}</span>
      </button>
      {status === 'failed' && <p role="status" className="max-w-xs text-xs text-ink-500">{t('skills.copyFailed')}</p>}
    </div>
  )
}

function SkillQuickstart() {
  const { t } = useLocale()
  const reduceMotion = useReducedMotion()
  const [hostIndex, setHostIndex] = useState(0)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const host = SKILL_HOSTS[hostIndex]
  const command = host.directory
    ? `mkdir -p ${host.directory} && git clone --depth 1 ${REPO_URL}.git /tmp/cococv && cp -R /tmp/cococv/skills/resume-agent ${host.directory}/`
    : `pip install "git+${REPO_URL}.git" && cococv skill install --harness universal`
  const prompt = t('skills.prompt')

  return (
    <section id="skills-quickstart" aria-labelledby="skills-title" className="scroll-mt-20 border-t border-hairline px-6 py-16 sm:py-20">
      <div className="mx-auto max-w-6xl">
        <motion.div {...scrollReveal(reduceMotion, 0, 20)} className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
          <div className="max-w-3xl">
            <p className="ed-eyebrow">{t('skills.eyebrow')}</p>
            <h2 id="skills-title" className="mt-4 font-serifcn text-2xl font-bold tracking-tight text-ink sm:text-[2rem] sm:leading-tight">{t('skills.title')}</h2>
            <p className="mt-4 text-[15px] leading-relaxed text-ink-500">{t('skills.desc')}</p>
          </div>
          <p className="hidden font-mono text-xs leading-relaxed text-ink-400 lg:block lg:pb-1 lg:text-right">
            {t('skills.host.universal')}<br />{t('skills.host.claude')} · {t('skills.host.codex')} · {t('skills.host.cli')}
          </p>
        </motion.div>

        <motion.div {...scrollReveal(reduceMotion, 0.08, 24)} className="mt-9 border border-hairline bg-paper-50 neo:border-2 neo:border-black">
          <div role="tablist" aria-label={t('skills.hostLabel')} className="flex flex-wrap border-b border-hairline">
            {SKILL_HOSTS.map(({ id }, index) => (
              <button
                key={id}
                ref={(el) => { tabRefs.current[index] = el }}
                id={`skills-tab-${id}`}
                type="button"
                role="tab"
                aria-selected={index === hostIndex}
                aria-controls="skills-install-panel"
                tabIndex={index === hostIndex ? 0 : -1}
                onClick={() => setHostIndex(index)}
                onKeyDown={(event) => {
                  let next = index
                  if (event.key === 'ArrowRight') next = (index + 1) % SKILL_HOSTS.length
                  else if (event.key === 'ArrowLeft') next = (index + SKILL_HOSTS.length - 1) % SKILL_HOSTS.length
                  else if (event.key === 'Home') next = 0
                  else if (event.key === 'End') next = SKILL_HOSTS.length - 1
                  else return
                  event.preventDefault()
                  setHostIndex(next)
                  tabRefs.current[next]?.focus()
                }}
                className={`border-r border-hairline px-4 py-3 text-left font-mono text-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-brand sm:text-[13px] ${index === hostIndex ? 'bg-ink text-paper' : 'text-ink-500 hover:text-ink'}`}
              >
                {t(`skills.host.${id}`)}
              </button>
            ))}
          </div>
          <div className="grid lg:grid-cols-2">
            <div id="skills-install-panel" role="tabpanel" aria-labelledby={`skills-tab-${host.id}`} tabIndex={0} className="min-w-0 p-5 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-brand sm:p-7">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-ink">{t('skills.installTitle')}</h3>
              <pre
                key={`cmd-${host.id}`}
                className="ed-sheet-lay my-4 whitespace-pre-wrap break-words border border-hairline bg-paper-100/80 p-4 font-mono text-xs leading-7 text-ink sm:text-sm neo:border-black"
              ><code>{command}</code></pre>
              <SkillCopyButton key={command} text={command} label={t('skills.copyCommand')} />
              <p className="mt-4 text-xs leading-relaxed text-ink-500">
                {host.id === 'cli' ? `${t('skills.installPiHint')} ${t('skills.installHint')}` : t('skills.installHint')}
              </p>
            </div>
            <div className="min-w-0 border-t border-hairline p-5 sm:p-7 lg:border-l lg:border-t-0">
              <h3 className="font-mono text-xs font-semibold uppercase tracking-[0.12em] text-ink">{t('skills.promptTitle')}</h3>
              <div className="my-4 select-text border border-hairline bg-paper-50 px-4 py-3.5 neo:border-black">
                {prompt.split('\n').map((line, idx) => (
                  <p key={idx} className="flex items-baseline gap-2.5 py-1.5 text-[13px] leading-relaxed text-ink-700">
                    <span className="shrink-0 font-mono text-[10px] font-semibold text-brand">{String(idx + 1).padStart(2, '0')}</span>
                    <span>{line}</span>
                  </p>
                ))}
              </div>
              <SkillCopyButton key={prompt} text={prompt} label={t('skills.copyPrompt')} />
              <p className="mt-4 text-xs leading-relaxed text-ink-500">{t('skills.promptHint')}</p>
            </div>
          </div>
        </motion.div>

        {/* 40 秒实拍演示：preload=metadata 只拉取元数据，不拖慢首屏与手机流量 */}
        <motion.div {...scrollReveal(reduceMotion, 0.06, 24)} className="mt-8 grid items-center gap-6 border border-hairline bg-paper-50 p-5 sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] neo:border-2 neo:border-black">
          <div>
            <h3 className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-ink">
              <PlayCircle aria-hidden="true" className="h-4 w-4 text-brand" />
              {t('skills.videoTitle')}
            </h3>
            <ol className="mt-4 divide-y divide-hairline border-y border-hairline">
              {(['1', '2', '3'] as const).map((n) => (
                <li key={n} className="flex items-center gap-3 py-2.5 text-sm leading-relaxed text-ink-700">
                  <span className="shrink-0 font-mono text-xs font-semibold text-brand">{n}</span>
                  <span>{t(`skills.videoCaption${n}` as DictKey)}</span>
                </li>
              ))}
            </ol>
            <a
              href={SKILL_DEMO_VIDEO_GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-brand-deep underline underline-offset-4 transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand"
            >
              <Github aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{t('skills.videoFallback')}</span>
            </a>
          </div>
          <div className="overflow-hidden border border-hairline bg-black neo:border-black">
            <video
              className="aspect-video h-auto w-full"
              src={SKILL_DEMO_VIDEO_URL}
              poster="/skill-demo-poster.png"
              controls
              playsInline
              preload="metadata"
            />
          </div>
        </motion.div>

        <ol className="mt-8 border-t border-hairline md:grid md:grid-cols-3 md:gap-x-8">
          {([
            { step: '1' },
            { step: '2' },
            { step: '3' },
          ] as const).map(({ step }, idx) => (
            <motion.li key={step} {...scrollReveal(reduceMotion, idx * 0.09, 18)} className="border-b border-hairline py-5">
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-xs font-semibold text-brand">0{step}</span>
                <h3 className="text-sm font-semibold text-ink">{t(`skills.step${step}.title`)}</h3>
              </div>
              <p className="mt-2 pl-8 text-sm leading-relaxed text-ink-500">{t(`skills.step${step}.desc`)}</p>
              {step === '3' && (
                <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 pl-8 text-xs font-medium text-brand-deep">
                  <Link to="/templates" className="underline underline-offset-4 hover:text-brand focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand">{t('skills.templates')}</Link>
                  <Link to="/workspace/new" className="underline underline-offset-4 hover:text-brand focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand">{t('skills.workspace')}</Link>
                  <a
                    href={SKILL_GUIDE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline underline-offset-4 hover:text-brand focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand"
                  >
                    {t('skills.githubGuide')}
                  </a>
                </div>
              )}
            </motion.li>
          ))}
        </ol>
      </div>
    </section>
  )
}

export default function LandingPage() {
  const navigate = useNavigate()
  const { hash } = useLocation()

  useEffect(() => {
    if (!hash) return
    const target = document.getElementById(hash.slice(1))
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [hash])
  const { t, locale } = useLocale()
  const imgSuffix = locale === 'en' ? '-en' : ''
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
  const [heroInput, setHeroInput] = useState('')
  const [heroImages, setHeroImages] = useState<File[]>([])
  const [exampleIndex, setExampleIndex] = useState(1)
  const [lightbox, setLightbox] = useState(false)
  const [proofMode, setProofMode] = useState<'markup' | 'clean'>('markup')
  const [seenProofRows, setSeenProofRows] = useState<Record<number, boolean>>({})
  const proofRowRefs = useRef<(HTMLLIElement | null)[]>([])
  const heroRef = useRef<HTMLElement>(null)
  const logoutMenuRef = useRef<HTMLDivElement>(null)
  const wechatMenuRef = useRef<HTMLDivElement>(null)

  // 整页滚动进度尺线 + 首屏 A4 叠纸轻量视差
  const { scrollYProgress } = useScroll()
  const scrollRuleScale = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 })
  const { scrollYProgress: heroScroll } = useScroll({ target: heroRef, offset: ['start start', 'end start'] })
  const sheetBack2Y = useTransform(heroScroll, [0, 1], [0, 18])
  const sheetBack1Y = useTransform(heroScroll, [0, 1], [0, 9])
  const sheetFrontY = useTransform(heroScroll, [0, 1], [0, -14])
  const vellumY = useTransform(heroScroll, [0, 1], [0, -28])

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') {
      setSeenProofRows({ 0: true, 1: true, 2: true })
      return
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return
          const idx = Number((entry.target as HTMLElement).dataset.proofIdx)
          if (!Number.isNaN(idx)) {
            setSeenProofRows((prev) => (prev[idx] ? prev : { ...prev, [idx]: true }))
          }
          observer.unobserve(entry.target)
        })
      },
      { threshold: 0.25 },
    )
    proofRowRefs.current.forEach((el) => {
      if (el) observer.observe(el)
    })
    return () => observer.disconnect()
  }, [])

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
  const handleHeroPaste = (e: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const files = Array.from(e.clipboardData?.items || [])
      .filter((it) => it.kind === 'file' && it.type.startsWith('image/'))
      .map((it) => it.getAsFile())
      .filter((f): f is File => !!f)
    if (files.length === 0) return
    e.preventDefault()
    setHeroImages((prev) => [...prev, ...files].slice(0, 2))
  }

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

  // 三份真实 XeLaTeX 示例（后端 / AI Agent / 前端），随中英文切换对应实拍图
  const examples = useMemo(
    () => [
      {
        src: `/examples/latex-example-backend${imgSuffix}.png`,
        title: t('landing.ex1Title'),
        sub: t('landing.ex1Sub'),
        tab: t('landing.exTab1'),
      },
      {
        src: `/examples/latex-example-ai-agent${imgSuffix}.png`,
        title: t('landing.ex2Title'),
        sub: t('landing.ex2Sub'),
        tab: t('landing.exTab2'),
      },
      {
        src: `/examples/latex-example-frontend${imgSuffix}.png`,
        title: t('landing.ex3Title'),
        sub: t('landing.ex3Sub'),
        tab: t('landing.exTab3'),
      },
    ],
    [t, imgSuffix],
  )
  const example = examples[exampleIndex]

  // 文案随语言变化，用 useMemo 避免每次渲染重建
  const heroChips = useMemo(
    () => [
      { label: t('landing.chipFreshman'), action: 'text' as const },
      { label: t('landing.chipJd'), action: 'jd' as const },
      { label: t('landing.chipQuantify'), action: 'text' as const },
    ],
    [t],
  )
  const rewrites = useMemo(
    () =>
      (['1', '2', '3'] as const).map((n) => ({
        kind: t(`rewrite.kind${n}` as DictKey),
        before: t(`rewrite.before${n}` as DictKey),
        after: t(`rewrite.after${n}` as DictKey),
        note: t(`rewrite.note${n}` as DictKey),
      })),
    [t],
  )
  const capabilities = useMemo(
    () =>
      (['1', '2', '3', '4', '5', '6'] as const).map((n) => ({
        num: n,
        title: t(`cap.${n}.title` as DictKey),
        desc: t(`cap.${n}.desc` as DictKey),
      })),
    [t],
  )
  const outputSpec = useMemo(
    () =>
      (['engine', 'tpl', 'export', 'price'] as const).map((k) => ({
        label: t(`output.${k}.label` as DictKey),
        value: t(`output.${k}.value` as DictKey),
        hint: t(`output.${k}.hint` as DictKey),
      })),
    [t],
  )
  const faqItems: { q: string; a: ReactNode }[] = useMemo(
    () => [
      {
        q: t('faq.q1'),
        a: (
          <div className="space-y-3">
            <div className="flex flex-wrap gap-2">
              {(['faq.a1Pill1', 'faq.a1Pill2', 'faq.a1Pill3', 'faq.a1Pill4', 'faq.a1Pill5'] as const).map((k) => (
                <span
                  key={k}
                  className="inline-flex items-center border border-hairline px-2.5 py-1 font-mono text-[11px] font-medium text-ink-700 neo:border-black"
                >
                  {t(k)}
                </span>
              ))}
            </div>
            <p className="whitespace-pre-wrap">{t('faq.a1')}</p>
          </div>
        ),
      },
      { q: t('faq.q2'), a: t('faq.a2') },
      {
        q: t('faq.q3'),
        a: (
          <>
            {t('faq.a3')}{' '}
            <Link to="/privacy" className="text-brand-deep underline underline-offset-2">
              {t('faq.q3link')}
            </Link>
            .
          </>
        ),
      },
      {
        q: t('faq.q4'),
        a: (
          <>
            {t('faq.a4')}{' '}
            <Link to="/terms" className="text-brand-deep underline underline-offset-2">
              {t('faq.q4link')}
            </Link>
            .
          </>
        ),
      },
    ],
    [t],
  )

  // 只给首屏标题用一次入场，其余章节不做统一淡入（避免 M1「所有元素同一套淡入」）
  const heroIn = reduceMotion
    ? {}
    : {
        initial: { opacity: 0, y: 10 },
        animate: { opacity: 1, y: 0 },
        transition: { duration: 0.5, ease: [0.16, 1, 0.3, 1] as const },
      }

  return (
    <div className="ed-canvas ed-gridlines min-h-screen font-hero text-ink antialiased selection:bg-brand-soft selection:text-ink">
      {/* 顶部导航：发丝线极简报头 */}
      <nav className="fixed left-0 right-0 top-0 z-50 border-b border-hairline/80 bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <button
            type="button"
            className="group flex min-w-0 shrink-0 cursor-pointer items-center focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand"
            onClick={() => navigate('/')}
          >
            <BrandLogo size="md" />
          </button>

          <div className="flex items-center gap-0.5">
            <NavIconButton
              label={t('nav.templatesTitle')}
              onClick={() => navigate('/templates')}
              className="ed-nav-link hidden md:flex"
            >
              <span className="text-xs font-medium">{t('nav.templates')}</span>
            </NavIconButton>
            <a
              href="#skills-quickstart"
              className="ed-nav-link hidden h-8 items-center px-2 text-xs font-medium text-ink-500 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand md:flex"
              title={t('skills.jump')}
              aria-label={t('skills.jump')}
            >
              {t('skills.jump')}
            </a>
            {canUseDarkMode && (
              <NavIconButton
                label={isDark ? t('nav.toLight') : t('nav.toDark')}
                onClick={() => setTheme(isDark ? 'light' : 'dark')}
              >
                {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                <span className="hidden text-xs font-medium lg:inline">{isDark ? t('nav.lightMode') : t('nav.darkMode')}</span>
              </NavIconButton>
            )}
            <div className="relative hidden md:block" ref={wechatMenuRef}>
              <NavIconButton label={t('nav.contactTitle')} onClick={() => setShowWechatCard((prev) => !prev)}>
                <WechatIcon className="h-4 w-4 shrink-0 text-[#07C160]" />
                <span className="hidden text-xs font-medium lg:inline">{t('nav.contact')}</span>
              </NavIconButton>
              <AnimatePresence>
                {showWechatCard && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    transition={{ duration: 0.14 }}
                    className="absolute right-0 top-full z-50 mt-2 w-[220px] overflow-hidden border border-hairline bg-paper-50 shadow-elev-lg neo:border-black"
                  >
                    <div className="border-b border-hairline p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <div className="text-sm font-semibold text-ink">{t('nav.contactTitle')}</div>
                          <div className="mt-1 text-xs text-ink-500">{t('nav.contactDesc')}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowWechatCard(false)}
                          className="p-1 text-ink-400 transition-colors hover:text-ink"
                          aria-label={t('common.close')}
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                    <div className="p-4">
                      <img
                        src="/contact-wechat-qr.jpg"
                        alt="WeChat QR"
                        className="w-full object-cover"
                      />
                      <div className="mt-3 text-center text-[11px] text-ink-400">
                        {t('nav.contactNote')}
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
            {/* 界面皮肤:点击弹出选择框(Landing 与 Workspace 共用同一 localStorage + <html> data-skin) */}
            <NavIconButton label={t('nav.skinTitle')} onClick={() => setShowSkinPicker(true)}>
              <Palette className="h-4 w-4 shrink-0" />
              <span className="hidden text-xs font-medium lg:inline">{t('nav.skin')}</span>
            </NavIconButton>
            <SkinPickerModal
              open={showSkinPicker}
              onPicked={() => setShowSkinPicker(false)}
              onClose={() => setShowSkinPicker(false)}
            />
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden h-8 items-center gap-1.5 px-2 text-ink-500 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand md:flex"
              title={t('nav.githubTitle')}
              aria-label={githubStars === null ? t('nav.githubTitle') : t('nav.githubStars', { n: githubStars.toLocaleString() })}
            >
              <Github className="h-4 w-4 shrink-0" />
              {githubStars !== null && (
                <span className="font-mono text-xs font-medium tabular-nums">
                  {githubStars.toLocaleString()}
                </span>
              )}
            </a>

            <LanguageToggle className="hidden sm:flex" />

            <span className="mx-1.5 hidden h-4 w-px bg-hairline sm:block" />

            {agentEnabled && (
              <button
                type="button"
                onClick={handleOpenAgent}
                className="hidden h-8 items-center gap-1.5 px-2.5 text-sm font-medium text-ink-700 transition-colors hover:text-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand md:flex"
              >
                <AiSparkIcon active className="h-[17px] w-[17px] text-brand" />
                <span>{t('nav.agent')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/my-resumes')}
              className="inline-flex h-8 items-center justify-center gap-1.5 bg-brand px-4 text-xs font-medium text-white transition-colors hover:bg-brand-deep focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand focus-visible:ring-offset-2"
            >
              <MyResumesIcon active className="h-[15px] w-[15px]" />
              {t('nav.myResumes')}
            </button>
          </div>
        </div>
        {!reduceMotion && (
          <motion.div
            aria-hidden="true"
            style={{ scaleX: scrollRuleScale }}
            className="pointer-events-none absolute bottom-0 left-0 right-0 h-[2px] origin-left bg-brand/85"
          />
        )}
      </nav>

      {/* 首屏：非对称印刷编辑部版式——左栏标题与编号入口，右栏真实 A4 纸样张与红笔批注 */}
      <section ref={heroRef} className="px-6 pb-10 pt-24">
        <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-14">
          <motion.div {...heroIn} className="max-w-xl">
            <ul className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] uppercase tracking-[0.14em] text-ink-400" aria-label="At a glance">
              <li>{t('landing.glanceFree')}</li>
              <li aria-hidden="true" className="h-px w-4 bg-ink-300" />
              <li>{t('landing.glanceNoLogin')}</li>
              <li aria-hidden="true" className="h-px w-4 bg-ink-300" />
              <li>{t('landing.glanceA4')}</li>
            </ul>

            <h1 className="ed-ink-settle mt-5 font-serifcn text-[2.35rem] font-bold leading-[1.16] tracking-[-0.015em] text-ink sm:text-[2.9rem] lg:text-[3.15rem]">
              {t('landing.title1')}
              {t('landing.title2') ? (
                <>
                  <br />
                  {t('landing.title2')}
                </>
              ) : null}
            </h1>

            <p className="mt-4 max-w-lg whitespace-pre-wrap text-[15px] leading-relaxed text-ink-500">
              {t('landing.sub')}
            </p>

            <motion.hr
              initial={reduceMotion ? false : { scaleX: 0 }}
              animate={{ scaleX: 1 }}
              transition={{ duration: 0.7, delay: 0.12, ease: EDITORIAL_EASE }}
              className="mt-6 origin-left border-ink"
            />

            {agentEnabled ? (
              <div className="mt-6">
                {heroImages.length > 0 && (
                  <div className="mb-2.5 flex flex-wrap gap-2">
                    {heroImages.map((file, i) => (
                      <div key={i} className="relative h-14 w-14 overflow-hidden border border-hairline">
                        <img src={URL.createObjectURL(file)} alt="粘贴的简历截图" className="h-full w-full object-cover" />
                        <button
                          type="button"
                          aria-label={t('common.close')}
                          onClick={() => setHeroImages((prev) => prev.filter((_, j) => j !== i))}
                          className="absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-ink text-paper transition-colors hover:bg-red-600"
                        >
                          <X className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* 排字间输入条：发丝线直角框，蓝色提交印章 */}
                <form
                  onSubmit={handleHeroSubmit}
                  className="flex items-stretch border border-hairline bg-paper-50 transition-colors focus-within:border-brand neo:border-black"
                >
                  <button
                    type="button"
                    onClick={() => navigate('/create-new')}
                    title={t('landing.importExisting')}
                    aria-label={t('landing.importExisting')}
                    className="flex w-11 shrink-0 items-center justify-center border-r border-hairline text-ink-400 transition-colors hover:text-ink"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} />
                  </button>
                  <input
                    type="text"
                    value={heroInput}
                    onChange={(e) => setHeroInput(e.target.value)}
                    onPaste={handleHeroPaste}
                    placeholder={t('landing.placeholder')}
                    className="h-12 min-w-0 flex-1 bg-transparent px-3.5 text-[15px] text-ink placeholder:text-ink-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label={t('landing.start')}
                    disabled={!heroInput.trim() && heroImages.length === 0}
                    className="flex w-12 shrink-0 items-center justify-center bg-brand text-white transition-colors hover:bg-brand-deep disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <ArrowUp className="h-4 w-4" strokeWidth={2.25} />
                  </button>
                </form>
                <p className="mt-2 font-mono text-[11px] text-ink-400">{t('landing.pasteHint')}</p>

                {/* 快捷动作行：目录式文字链，发丝点分隔 */}
                <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2.5 text-[13px] text-ink-600">
                  <button
                    type="button"
                    onClick={() => startWithText(heroChips[0]?.label || t('landing.chipFreshman'))}
                    className="inline-flex items-center gap-1.5 underline-offset-4 transition-colors hover:text-brand-deep hover:underline"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-ink-400" />
                    <span>{t('landing.stripBuild')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/create-new')}
                    className="inline-flex items-center gap-1.5 underline-offset-4 transition-colors hover:text-brand-deep hover:underline"
                  >
                    <Upload className="h-3.5 w-3.5 text-ink-400" />
                    <span>{t('landing.stripImport')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={startJdOptimize}
                    className="inline-flex items-center gap-1.5 underline-offset-4 transition-colors hover:text-brand-deep hover:underline"
                  >
                    <Target className="h-3.5 w-3.5 text-ink-400" />
                    <span>{t('landing.stripJd')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startWithText(t('landing.chipQuantify'))}
                    className="inline-flex items-center gap-1.5 underline-offset-4 transition-colors hover:text-brand-deep hover:underline"
                  >
                    <Wand2 className="h-3.5 w-3.5 text-ink-400" />
                    <span>{t('landing.stripQuantify')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/templates')}
                    className="inline-flex items-center gap-1.5 underline-offset-4 transition-colors hover:text-brand-deep hover:underline"
                  >
                    <LayoutGrid className="h-3.5 w-3.5 text-ink-400" />
                    <span>{t('landing.stripTemplates')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/my-resumes')}
                    className="inline-flex items-center gap-1.5 underline-offset-4 transition-colors hover:text-brand-deep hover:underline"
                  >
                    <FileText className="h-3.5 w-3.5 text-ink-400" />
                    <span>{t('landing.stripLatex')}</span>
                  </button>
                </div>
              </div>
            ) : (
              // 网页 Agent 默认隐藏后，首屏承接「在线工作台」与「本地 Agent Skills」两条编号主线
              <div className="mt-2">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-hairline py-5">
                  <span className="w-8 shrink-0 font-mono text-sm font-semibold text-brand">01</span>
                  <div className="min-w-0 flex-1 basis-56">
                    <h2 className="text-[15px] font-semibold text-ink">{t('landing.laneWorkspaceTitle')}</h2>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-500">{t('landing.laneWorkspaceDesc')}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/create-new')}
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 bg-brand px-5 text-sm font-medium text-white transition-colors hover:bg-brand-deep focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand focus-visible:ring-offset-2"
                  >
                    {t('landing.laneWorkspaceCta')}
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-3 border-b border-hairline py-5">
                  <span className="w-8 shrink-0 font-mono text-sm font-semibold text-brand">02</span>
                  <div className="min-w-0 flex-1 basis-56">
                    <h2 className="text-[15px] font-semibold text-ink">{t('landing.laneSkillsTitle')}</h2>
                    <p className="mt-1 text-[13px] leading-relaxed text-ink-500">{t('landing.laneSkillsDesc')}</p>
                  </div>
                  <a
                    href="#skills-quickstart"
                    className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 border border-ink px-5 text-sm font-medium text-ink transition-colors hover:bg-ink hover:text-paper focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand neo:border-black"
                  >
                    {t('landing.laneSkillsCta')}
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            )}
          </motion.div>

          {/* 右栏：真实 XeLaTeX A4 样张堆叠台，磨砂批注卡压在右下角 */}
          <div className="relative mx-auto w-full max-w-[380px] lg:mx-0 lg:justify-self-end">
            <div className="mb-3 flex items-end justify-between gap-3">
              <div className="flex flex-wrap gap-x-4 gap-y-1" aria-label={t('landing.examplesLabel')}>
                {examples.map((ex, i) => (
                  <button
                    key={ex.src}
                    type="button"
                    aria-pressed={i === exampleIndex}
                    onClick={() => setExampleIndex(i)}
                    className={`border-b pb-0.5 font-mono text-xs transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand ${
                      i === exampleIndex
                        ? 'border-ink font-semibold text-ink'
                        : 'border-transparent text-ink-400 hover:text-ink'
                    }`}
                  >
                    {ex.tab}
                  </button>
                ))}
              </div>
              <span className="shrink-0 font-mono text-[10px] tracking-[0.1em] text-ink-400">XeLaTeX · A4</span>
            </div>

            <div className="relative">
              {/* 叠层底纸：微微错位的两张垫纸，随滚动产生轻量景深视差 */}
              <motion.div
                aria-hidden="true"
                style={reduceMotion ? undefined : { y: sheetBack2Y }}
                className="absolute inset-0 translate-x-3 translate-y-3 rotate-[1.6deg] border border-hairline bg-paper-100 neo:border-black"
              />
              <motion.div
                aria-hidden="true"
                style={reduceMotion ? undefined : { y: sheetBack1Y }}
                className="absolute inset-0 translate-x-1.5 translate-y-1.5 rotate-[0.8deg] border border-hairline bg-paper-50 neo:border-black"
              />

              <motion.div style={reduceMotion ? undefined : { y: sheetFrontY }} className="relative">
                <button
                  key={example.src}
                  type="button"
                  onClick={() => setLightbox(true)}
                  title={t('landing.previewHint')}
                  className="ed-sheet-lay group relative block w-full overflow-hidden border border-hairline bg-paper-50 text-left shadow-[0_18px_45px_-20px_rgba(10,10,11,0.16),0_2px_6px_rgba(10,10,11,0.04)] transition-shadow hover:shadow-elev-md focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand neo:border-2 neo:border-black neo:shadow-[6px_6px_0px_0px_#000000]"
                >
                  <div className="relative aspect-[210/297] w-full overflow-hidden bg-white">
                    <img
                      src={example.src}
                      alt={example.title}
                      loading="eager"
                      className="h-full w-full object-cover object-top"
                    />
                    {/* 红笔校样痕迹：逐笔手绘圈注、行间竖杠、右下对勾 */}
                    <svg className="pointer-events-none absolute inset-0 h-full w-full text-pen/90" viewBox="0 0 100 141" preserveAspectRatio="none" aria-hidden="true">
                      <path d="M22 6.2 C 24 1.6, 77 1.2, 80.5 4.6 C 83.5 7.8, 34 9.6, 20 7 C 14 5.6, 25 2.6, 42 2.3" className="ed-pen-draw ed-pen-d1" strokeWidth="0.6" />
                      <path d="M3.2 31 C 2.2 31.4, 2 46, 3 47.2" className="ed-pen-draw ed-pen-d2" strokeWidth="0.6" />
                      <path d="M88 30.8 l1.8 2.4 l3.6 -5" className="ed-pen-draw ed-pen-d3" strokeWidth="0.75" />
                    </svg>
                  </div>
                </button>
              </motion.div>

              {/* 磨砂纸面红笔批注卡：校对编辑的现场痕迹 + 独立视差浮层 */}
              <motion.div
                style={reduceMotion ? undefined : { y: vellumY }}
                initial={reduceMotion ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.65, delay: 0.25, ease: EDITORIAL_EASE }}
                className="absolute -bottom-5 -right-2 w-56 rotate-[1.5deg] border border-hairline bg-paper-50/85 p-3.5 shadow-elev-md backdrop-blur-md sm:-right-5 neo:border-black neo:bg-paper-50 neo:shadow-[4px_4px_0px_0px_#000000]"
              >
                <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.1em] text-ink-400">
                  <span>XeLaTeX</span>
                  <span>1P</span>
                </div>
                <p className="mt-1.5 text-[13px] font-semibold leading-snug text-ink">{example.title}</p>
                <p className="mt-0.5 truncate text-[11px] leading-relaxed text-ink-500">{example.sub}</p>
                <p className="pen-note mt-2 flex items-end gap-1 font-serifcn text-[13.5px] italic leading-snug">
                  <span>{t('landing.vellumNote')}</span>
                  <svg key={`arrow-${example.src}`} viewBox="0 0 60 24" className="h-4 w-10 shrink-0" aria-hidden="true">
                    <path d="M2 18 C 18 22, 38 18, 54 6 M46 5 L55 5 L53 13" className="ed-pen-draw ed-pen-d4" strokeWidth="2" />
                  </svg>
                </p>
              </motion.div>
            </div>
          </div>
        </div>

        {/* 真实 XeLaTeX 高清实拍放大预览 Lightbox */}
        <AnimatePresence>
          {lightbox && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm sm:p-6"
              onClick={() => setLightbox(false)}
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.18 }}
                className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden border border-hairline bg-paper-50 shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between gap-4 border-b border-hairline px-5 py-3.5">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-ink">{example.title}</div>
                    <div className="truncate text-xs text-ink-500">{example.sub}</div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLightbox(false)
                        navigate('/templates')
                      }}
                      className="inline-flex h-8 items-center gap-1.5 bg-brand px-3.5 text-xs font-medium text-white transition-colors hover:bg-brand-deep"
                    >
                      <span>{t('landing.useTemplate')}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLightbox(false)}
                      aria-label={t('common.close')}
                      className="p-1.5 text-ink-400 transition-colors hover:text-ink"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                </div>
                <div className="flex-1 overflow-y-auto bg-paper-100/80 p-4 sm:p-6">
                  <img
                    src={example.src}
                    alt={example.title}
                    className="mx-auto w-full max-w-[680px] border border-hairline bg-white"
                  />
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </section>

      <SkillQuickstart />

      {/* 红笔批改对比：印刷校对表式分栏，原句划线、改后落笔、红笔批注收尾 */}
      <section className="border-t border-hairline px-6 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <motion.div {...scrollReveal(reduceMotion, 0, 20)} className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-end">
            <div className="max-w-2xl">
              <p className="ed-eyebrow">{t('rewrite.beforeTag')} → {t('rewrite.afterTag')}</p>
              <h2 className="mt-4 font-serifcn text-2xl font-bold tracking-tight text-ink sm:text-[2rem] sm:leading-tight">
                {t('rewrite.title')}
              </h2>
              <p className="mt-2.5 max-w-lg whitespace-pre-wrap text-sm leading-relaxed text-ink-500">
                {t('rewrite.desc')}
              </p>
            </div>
            <div className="inline-flex self-start border border-ink lg:self-end neo:border-black" role="group" aria-label={t('rewrite.title')}>
              {(['markup', 'clean'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  aria-pressed={proofMode === mode}
                  onClick={() => setProofMode(mode)}
                  className={`h-9 px-4 font-mono text-xs font-medium tracking-[0.1em] transition-colors ${
                    proofMode === mode
                      ? 'bg-ink text-paper'
                      : 'bg-paper-50 text-ink-500 hover:text-ink'
                  }`}
                >
                  {t(mode === 'markup' ? 'rewrite.modeMarkup' : 'rewrite.modeClean')}
                </button>
              ))}
            </div>
          </motion.div>

          <motion.div {...ruleReveal(reduceMotion, 0.08)} className="mt-10 h-px origin-left bg-ink" />
          <ol className={proofMode === 'clean' ? 'ed-proof-clean' : ''}>
            {rewrites.map((item, idx) => (
              <motion.li
                key={item.kind}
                ref={(el) => { proofRowRefs.current[idx] = el }}
                data-proof-idx={idx}
                {...scrollReveal(reduceMotion, idx * 0.08, 18)}
                className={`ed-prow ${seenProofRows[idx] ? 'is-seen' : ''} grid gap-x-10 gap-y-3 border-b border-hairline py-7 md:grid-cols-[170px_minmax(0,1fr)_240px]`}
              >
                <div className="flex items-baseline gap-3 md:block">
                  <span className="font-mono text-sm font-semibold text-brand">0{idx + 1}</span>
                  <h3 className="text-[13px] font-semibold leading-snug text-ink md:mt-1.5">{item.kind}</h3>
                </div>
                <div>
                  <div className="ed-before-wrap">
                    <p className="text-[14px] leading-relaxed">
                      <span className="ed-before-strike">{item.before}</span>
                    </p>
                  </div>
                  <p className={`flex items-start gap-2 text-[15px] font-medium leading-relaxed text-ink transition-[margin] duration-300 ${proofMode === 'clean' ? 'mt-0' : 'mt-3'}`}>
                    <svg viewBox="0 0 18 22" className="ed-caret mt-1 h-3 w-2.5 shrink-0 text-pen" aria-hidden="true">
                      <path d="M2 20 L9 6 L16 20" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    <span>{item.after}</span>
                  </p>
                </div>
                <p className="ed-prow-note pen-note font-serifcn text-[13px] italic leading-relaxed md:border-l md:border-hairline md:pl-5">
                  {item.note}
                </p>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      {/* 核心能力矩阵：目录式编号排版，用字阶与留白替代图标方块墙 */}
      <section className="border-t border-hairline px-6 py-16 sm:py-20">
        <div className="mx-auto max-w-6xl">
          <motion.div {...scrollReveal(reduceMotion, 0, 20)} className="max-w-2xl">
            <p className="ed-eyebrow">01 — 06</p>
            <h2 className="mt-4 font-serifcn text-2xl font-bold tracking-tight text-ink sm:text-[2rem] sm:leading-tight">
              {t('cap.title')}
            </h2>
            <p className="mt-3 whitespace-pre-wrap text-[15px] leading-relaxed text-ink-500">
              {t('cap.desc')}
            </p>
          </motion.div>

          <motion.div {...ruleReveal(reduceMotion, 0.06)} className="mt-10 h-px origin-left bg-hairline" />
          <ol className="sm:grid sm:grid-cols-2 sm:gap-x-12">
            {capabilities.map((cap, idx) => (
              <motion.li
                key={cap.num}
                {...scrollReveal(reduceMotion, (idx % 2) * 0.07 + Math.floor(idx / 2) * 0.05, 18)}
                className="ed-cap-item border-b border-hairline py-6"
              >
                <div className="flex items-baseline gap-3">
                  <span className="ed-cap-num inline-block font-mono text-xs font-semibold text-brand">{cap.num.padStart(2, '0')}</span>
                  <h3 className="text-[15px] font-semibold text-ink">{cap.title}</h3>
                </div>
                <p className="mt-2 whitespace-pre-wrap pl-8 text-sm leading-relaxed text-ink-500">
                  {cap.desc}
                </p>
              </motion.li>
            ))}
          </ol>
        </div>
      </section>

      {/* 产出规格 + 模板微缩画廊：左栏规格表，右栏纸样陈列 */}
      <section className="border-t border-hairline px-6 py-16 sm:py-20">
        <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[1.05fr_1fr] lg:gap-16">
          <div>
            <motion.div {...scrollReveal(reduceMotion, 0, 20)}>
              <p className="ed-eyebrow">A4 · PDF</p>
              <h2 className="mt-4 font-serifcn text-2xl font-bold tracking-tight text-ink sm:text-[2rem] sm:leading-tight">
                {t('output.title')}
              </h2>
              <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-ink-500">
                {t('output.desc')}
              </p>
            </motion.div>

            <motion.div {...ruleReveal(reduceMotion, 0.08)} className="mt-8 h-px origin-left bg-hairline" />
            <dl>
              {outputSpec.map((row, idx) => (
                <motion.div
                  key={row.label}
                  {...scrollReveal(reduceMotion, idx * 0.07, 14)}
                  className="grid grid-cols-[88px_130px_1fr] items-baseline gap-x-4 border-b border-hairline py-4"
                >
                  <dt className="font-mono text-xs text-ink-400">{row.label}</dt>
                  <dd className="font-serifcn text-lg font-bold text-ink">{row.value}</dd>
                  <dd className="text-xs leading-relaxed text-ink-500">{row.hint}</dd>
                </motion.div>
              ))}
            </dl>

            <motion.div {...scrollReveal(reduceMotion, 0.2, 12)} className="mt-7">
              <button
                type="button"
                onClick={() => navigate('/templates')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-deep underline underline-offset-4 transition-colors hover:text-brand"
              >
                <span>{t('landing.browseTemplates')}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </motion.div>
          </div>

          {/* 真实模板缩略图陈列：滚入错落展平 + hover 抽出抬升 */}
          <div className="grid grid-cols-3 items-start gap-5 self-center">
            {([
              { type: 'latex' as const, label: t('landing.tplLatex'), active: true, offset: '', initRotate: -2.2 },
              { type: 'asu-tech' as const, label: t('landing.tplTech'), active: false, offset: 'sm:mt-5', initRotate: 0 },
              { type: 'swiss-single' as const, label: t('landing.tplMinimal'), active: false, offset: 'sm:mt-10', initRotate: 2.2 },
            ]).map((tpl, idx) => (
              <motion.div
                key={tpl.type}
                initial={reduceMotion ? false : { opacity: 0, y: 32, rotate: tpl.initRotate }}
                whileInView={reduceMotion ? undefined : { opacity: 1, y: 0, rotate: 0 }}
                viewport={SCROLL_VIEWPORT}
                transition={{ duration: 0.62, delay: idx * 0.1, ease: EDITORIAL_EASE }}
                className={tpl.offset}
              >
                <button
                  type="button"
                  onClick={() => navigate('/templates')}
                  className="ed-tpl-sheet group flex w-full flex-col items-center focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-brand"
                >
                  <div className="flex w-full items-center justify-center overflow-hidden border border-hairline bg-paper-50 py-5 shadow-elev-xs transition-shadow group-hover:shadow-elev-md neo:border-black neo:shadow-none">
                    <div className="scale-[1.9] origin-center transition-transform duration-200 group-hover:scale-[2]">
                      <TemplateThumbnail type={tpl.type} isActive={tpl.active} />
                    </div>
                  </div>
                  <span className="mt-2.5 font-mono text-[11px] font-medium text-ink-500 group-hover:text-brand-deep">
                    {tpl.label}
                  </span>
                </button>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ：校样问答表，全部展开平铺 */}
      <section className="border-t border-hairline px-6 py-16 sm:py-20">
        <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[280px_1fr] lg:gap-16">
          <motion.div {...scrollReveal(reduceMotion, 0, 20)}>
            <h2 className="font-serifcn text-2xl font-bold tracking-tight text-ink sm:text-[2rem] sm:leading-tight">
              {t('faq.title')}
            </h2>
            <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-ink-500">
              {t('landing.faqHint')}
            </p>
          </motion.div>

          <div>
            <motion.div {...ruleReveal(reduceMotion, 0.06)} className="h-px origin-left bg-ink" />
            <dl>
              {faqItems.map((item, i) => (
                <motion.div
                  key={item.q}
                  {...scrollReveal(reduceMotion, i * 0.07, 16)}
                  className="grid gap-x-8 gap-y-2 border-b border-hairline py-6 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)]"
                >
                  <dt className="flex items-baseline gap-3 text-[15px] font-semibold text-ink">
                    <span className="font-mono text-xs font-semibold text-ink-400">{String(i + 1).padStart(2, '0')}</span>
                    {item.q}
                  </dt>
                  <dd className="text-[14.5px] leading-relaxed text-ink-500">{item.a}</dd>
                </motion.div>
              ))}
            </dl>
          </div>
        </div>
      </section>

      {/* 结尾 CTA：大号衬线收束 + 印章式主按钮 */}
      <section className="border-t border-hairline px-6 py-16 sm:py-24">
        <motion.div {...scrollReveal(reduceMotion, 0, 24)} className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-8 lg:flex-row lg:items-end">
          <div>
            <h2 className="font-serifcn text-3xl font-bold tracking-tight text-ink sm:text-4xl">
              {t('cta.title')}
              <span className="ed-cursor" aria-hidden="true" />
            </h2>
            <p className="mt-3 max-w-xl whitespace-pre-wrap text-base leading-relaxed text-ink-500">
              {t('cta.desc')}
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-3">
            <button
              onClick={() => navigate('/create-new')}
              className="inline-flex h-11 items-center gap-2 bg-brand px-6 text-sm font-medium text-white transition-colors hover:bg-brand-deep"
            >
              <span>{t('landing.startCreate')}</span>
              <ArrowRight className="h-4 w-4" />
            </button>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 border border-ink px-5 text-sm font-medium text-ink transition-colors hover:bg-ink hover:text-paper neo:border-black"
            >
              <Github className="h-4 w-4" />
              {t('cta.github')}
            </a>
          </div>
        </motion.div>
      </section>

      {/* 底部信息 */}
      <footer className="border-t border-hairline px-6 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" />
            <span className="text-sm text-ink-400">·</span>
            <span className="text-sm text-ink-500">{t('footer.tagline')}</span>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2">
            <Link
              to="/terms"
              className="text-sm text-ink-500 transition-colors hover:text-ink"
            >
              {t('footer.terms')}
            </Link>
            <Link
              to="/privacy"
              className="text-sm text-ink-500 transition-colors hover:text-ink"
            >
              {t('footer.privacy')}
            </Link>
            <Link
              to="/changelog"
              className="text-sm text-ink-500 transition-colors hover:text-ink"
            >
              {t('footer.changelog')}
            </Link>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 text-sm text-ink-500 transition-colors hover:text-ink"
            >
              <Github className="h-4 w-4" />
              {t('cta.github')}
            </a>
          </div>
        </div>
        {/* ICP 备案号（工信部合规要求：首页底部展示并链接至备案官网） */}
        <div className="mx-auto mt-4 max-w-6xl text-center sm:text-right">
          <a
            href="https://beian.miit.gov.cn"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-ink-400 transition-colors hover:text-ink"
          >
            {t('footer.icp')}
          </a>
        </div>
      </footer>

      {/* 左下角登录按钮 */}
      {(isAuthenticated || authEnabled) && (
        <div ref={logoutMenuRef} className="fixed bottom-6 left-6 z-50">
          {isAuthenticated ? (
            <div className="relative">
              <div
                className="flex cursor-pointer items-center gap-2.5 rounded-full border border-hairline bg-paper-50 py-1.5 pl-2 pr-4 shadow-elev-sm transition-colors hover:border-paper-300"
                onClick={() => setShowLogoutMenu(!showLogoutMenu)}
              >
                <Avatar
                  src={user?.image}
                  name={user?.username}
                  email={user?.email}
                  className="h-8 w-8"
                  textClassName="text-sm"
                />
                <span className="max-w-[150px] truncate text-sm font-medium text-ink">
                  {user?.username || user?.email}
                </span>
              </div>

              {/* 退出按钮下拉菜单 */}
              <AnimatePresence>
                {showLogoutMenu && (
                  <motion.div
                    initial={{ opacity: 0, y: -8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.14 }}
                    className="absolute bottom-full left-0 mb-2 min-w-[140px] overflow-hidden border border-hairline bg-paper-50 shadow-elev-lg"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setShowLogoutMenu(false)
                        logout()
                      }}
                      className="flex w-full items-center justify-center gap-2 whitespace-nowrap px-4 py-2.5 text-sm font-medium text-red-600 transition-colors hover:bg-red-50"
                    >
                      <LogOut className="h-4 w-4" />
                      {t('nav.logout')}
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openModal('login')}
              className="flex items-center gap-2.5 rounded-full border border-hairline bg-paper-50 py-1.5 pl-2 pr-5 shadow-elev-sm transition-colors hover:border-paper-300"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand">
                <LogIn className="h-4 w-4 text-white" strokeWidth={2.5} />
              </span>
              <span className="text-sm font-medium text-ink">{t('nav.login')}</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
