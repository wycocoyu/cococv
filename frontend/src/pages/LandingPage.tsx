import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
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
  Upload,
  Palette,
  LayoutGrid,
  Clock,
  CornerDownLeft,
} from 'lucide-react'
import { useEffect, useState, useRef, useMemo } from 'react'
import type { ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Avatar } from '@/components/Avatar'
import { BetaBadge } from '@/components/BetaBadge'
import { LanguageToggle } from '@/components/LanguageSwitch'
import { BrushFilter, BrushStroke } from '@/components/BrushStroke'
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
      <path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 4.882-1.98 7.32-1.434C20.49 5.7 16.96 2.188 8.691 2.188zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z" />
    </svg>
  )
}

const REPO_URL = 'https://github.com/wycocoyu/cococv'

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
      className={`flex h-8 items-center justify-center gap-1.5 rounded-md px-2 text-ink-500 transition-colors hover:bg-paper-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand ${className}`}
    >
      {children}
    </button>
  )
}

/** 首屏右侧的 A4 纸：一段真实简历节选，上面带红笔批改。
 * 这是全页唯一的「产品画面」——它画的是产品自己的产出物（一张排好版的纸），
 * 不是通用窗口外框。 */
function ResumeSheet({ t }: { t: (k: DictKey) => string }) {
  return (
    <div className="relative mx-auto w-full max-w-[440px]">
      {/* 草稿皮肤：一道笔刷压过纸的右下角，读作「这份草稿被划过一笔」 */}
      <BrushStroke className="pointer-events-none absolute -bottom-10 -right-16 hidden h-64 w-[28rem] -rotate-12 text-brand opacity-95 draft:block" />

      <div className="relative border border-hairline bg-paper-50 px-7 py-8 shadow-elev-md sm:px-9 sm:py-10">
        {/* 草稿皮肤：四角小字标注，取自海报的 OFFGRID / BEATS */}
        <div className="mb-4 hidden items-center justify-between text-[9px] font-semibold uppercase tracking-[0.16em] text-ink-400 draft:flex">
          <span>Draft</span>
          <span>Rev 01</span>
        </div>

        {/* 抬头 */}
        <div className="border-b border-ink pb-3">
          <div className="font-serif text-[26px] font-bold leading-tight tracking-tight text-ink">
            {t('sheet.name')}
          </div>
          {/* avoid-ai-design-ignore: SD4d —— 简历抬头用 · 分隔联系方式是简历排版的
              真实惯例(见任何一份真实简历),不是模板装饰件。 */}
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-ink-500">
            <span>{t('sheet.role')}</span>
            <span>{t('sheet.grade')}</span>
            <span>zhangsan@example.com</span>
          </div>
        </div>

        {/* 工作经历 */}
        <div className="mt-5">
          <div className="text-[11px] font-semibold tracking-[0.08em] text-ink">
            {t('sheet.work')}
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2 text-[12px]">
            <span className="font-semibold text-ink">{t('sheet.company')}</span>
            <span className="shrink-0 tabular-nums text-ink-400">2025.06 — 2025.09</span>
          </div>

          {/* 被红笔划掉的原句 */}
          <p className="pen-strike mt-2 text-[12.5px] leading-relaxed">
            {t('sheet.before')}
          </p>

          {/* 改写后的版本 */}
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink">
            {t('sheet.after')}
          </p>

          {/* 红笔批注 */}
          <p className="pen-note mt-2 flex gap-1.5 text-[11.5px] leading-snug">
            <span aria-hidden="true">↑</span>
            <span>{t('sheet.note')}</span>
          </p>
        </div>

        {/* 项目经历 */}
        <div className="mt-5">
          <div className="text-[11px] font-semibold tracking-[0.08em] text-ink">
            {t('sheet.project')}
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2 text-[12px]">
            <span className="font-semibold text-ink">{t('sheet.projName')}</span>
            <span className="shrink-0 tabular-nums text-ink-400">2025.02 — 2025.05</span>
          </div>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-700">
            {t('sheet.projDesc')}
          </p>
        </div>
      </div>

      {/* 纸张页脚：A4 标注 */}
      {/* avoid-ai-design-ignore: SD4d —— A4 · 1 页 是真实纸张规格标注 */}
      <div className="mt-2.5 flex items-center justify-between text-[11px] text-ink-400">
        <span>{t('sheet.footerLeft')}</span>
        <span>{t('sheet.footerRight')}</span>
      </div>
    </div>
  )
}

/** 「改」的示例：原句 → 改后，红笔批注 */
function RewriteExample({
  kind,
  before,
  after,
  note,
}: {
  kind: string
  before: string
  after: string
  note: string
}) {
  return (
    <div className="border-t border-hairline py-7 first:border-t-0 first:pt-0">
      <div className="grid gap-3 sm:grid-cols-[120px_1fr] sm:gap-6">
        <div className="text-sm font-semibold text-ink">{kind}</div>

        <div className="space-y-2.5">
          <p className="pen-strike text-[15px] leading-relaxed">{before}</p>
          <p className="text-[15px] leading-relaxed text-ink">{after}</p>
          <p className="pen-note flex gap-1.5 text-sm leading-snug">
            <span aria-hidden="true">↑</span>
            <span>{note}</span>
          </p>
        </div>
      </div>
    </div>
  )
}

export default function LandingPage() {
  const navigate = useNavigate()
  const { t } = useLocale()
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

  // 文案随语言变化，用 useMemo 避免每次渲染重建
  const heroChips = useMemo(() => [t('landing.chipFreshman')], [t])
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
      { q: t('faq.q1'), a: t('faq.a1') },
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
    <div className="ed-canvas min-h-screen font-hero text-ink antialiased selection:bg-brand-soft selection:text-ink">
      <BrushFilter />
      {/* 顶部导航：实底，不做毛玻璃（K3 玻璃拟态是反射动作，不是层级需要） */}
      <nav className="fixed left-0 right-0 top-0 z-50 border-b border-hairline bg-paper">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <div
            className="group flex min-w-0 shrink-0 cursor-pointer items-center gap-2.5"
            onClick={() => navigate('/')}
          >
            <div className="flex h-7 w-7 shrink-0 items-center justify-center bg-ink">
              <span className="font-mono text-[11px] font-black italic text-paper">CV</span>
            </div>
            <span className="text-[15px] font-bold tracking-tight text-ink">{t('nav.brand')}</span>
            <BetaBadge className="-ml-1 translate-y-[-6px]" />
          </div>

          <div className="flex items-center gap-1">
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="hidden h-8 items-center gap-1.5 rounded-md px-2 text-ink-500 transition-colors hover:bg-paper-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:flex"
              title={t('nav.githubTitle')}
              aria-label={githubStars === null ? t('nav.githubTitle') : t('nav.githubStars', { n: githubStars.toLocaleString() })}
            >
              <Github className="h-4 w-4 shrink-0" />
              {githubStars !== null && (
                <span className="text-xs font-medium tabular-nums">
                  {githubStars.toLocaleString()}
                </span>
              )}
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
                    className="absolute right-0 top-full z-50 mt-2 w-[220px] overflow-hidden rounded-lg border border-hairline bg-paper-50 shadow-elev-lg"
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
                          className="rounded p-1 text-ink-400 transition-colors hover:bg-paper-100 hover:text-ink"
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
                        className="w-full rounded object-cover"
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
            <NavIconButton
              label={t('nav.templatesTitle')}
              onClick={() => navigate('/templates')}
              className="hidden md:flex"
            >
              <LayoutGrid className="h-4 w-4 shrink-0" />
              <span className="hidden text-xs font-medium lg:inline">{t('nav.templates')}</span>
            </NavIconButton>
            <NavIconButton
              label={t('nav.changelogTitle')}
              onClick={() => navigate('/changelog')}
              className="hidden md:flex"
            >
              <Clock className="h-4 w-4 shrink-0" />
              <span className="hidden text-xs font-medium lg:inline">{t('nav.changelog')}</span>
            </NavIconButton>

            <LanguageToggle className="hidden sm:flex" />

            <span className="mx-1.5 hidden h-4 w-px bg-hairline sm:block" />

            {agentEnabled && (
              <button
                type="button"
                onClick={handleOpenAgent}
                className="hidden h-8 items-center gap-1.5 rounded-md px-2.5 text-sm font-medium text-ink-700 transition-colors hover:bg-paper-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:flex"
              >
                <Bot className="h-4 w-4 shrink-0 text-brand" />
                <span>{t('nav.agent')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/my-resumes')}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md bg-ink px-3 text-sm font-medium text-paper transition-colors hover:bg-ink-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
            >
              <FileText className="h-4 w-4 shrink-0" />
              {t('nav.myResumes')}
            </button>
          </div>
        </div>
      </nav>

      {/* 首屏：左栏是「信」，右栏是产品真正的产出物——一张带红笔批改的 A4 纸。
          左对齐两栏，不做居中首屏（L1/L2 是 AI 页面的第一模板）。 */}
      <section className="px-6 pb-20 pt-28 sm:pt-32">
        <div className="mx-auto grid max-w-6xl items-start gap-12 lg:grid-cols-[1fr_440px] lg:gap-16">
          <motion.div {...heroIn}>
            <h1 className="font-serif text-[2rem] font-bold leading-[1.22] tracking-tight text-ink sm:text-[2.5rem] lg:text-[2.75rem]">
              {t('landing.title1')}
              <br />
              {t('landing.title2')}
            </h1>

            <p className="mt-6 max-w-xl text-base leading-relaxed text-ink-500 sm:text-[17px]">
              {t('landing.sub')}
            </p>

            {agentEnabled ? (
              <div className="mt-9 max-w-xl">
                <form
                  onSubmit={handleHeroSubmit}
                  className="relative rounded-lg border border-hairline bg-paper-50 transition-colors focus-within:border-ink"
                >
                  {heroImages.length > 0 && (
                    <div className="flex flex-wrap gap-2 px-4 pt-4">
                      {heroImages.map((file, i) => (
                        <div key={i} className="relative h-16 w-16 overflow-hidden rounded border border-hairline">
                          <img src={URL.createObjectURL(file)} alt="粘贴的简历截图" className="h-full w-full object-cover" />
                          <button
                            type="button"
                            aria-label={t('common.close')}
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
                    placeholder={t('landing.placeholder')}
                    className="w-full resize-none bg-transparent px-4 py-3.5 pr-14 text-base text-ink placeholder:text-ink-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label={t('landing.start')}
                    disabled={!heroInput.trim() && heroImages.length === 0}
                    className="absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-md bg-ink text-paper transition-colors hover:bg-ink-700 disabled:cursor-not-allowed disabled:opacity-20"
                  >
                    <CornerDownLeft className="h-4 w-4" strokeWidth={2.25} />
                  </button>
                </form>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {heroChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => (chip === JD_OPTIMIZE_CHIP ? startJdOptimize() : startWithText(chip))}
                      className="rounded-md border border-hairline px-3 py-1.5 text-xs text-ink-500 transition-colors hover:border-paper-300 hover:text-ink"
                    >
                      {chip}
                    </button>
                  ))}
                </div>

                <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
                  <button
                    type="button"
                    onClick={() => navigate('/create-new')}
                    className="inline-flex items-center gap-1.5 text-ink-700 underline-offset-4 transition-colors hover:text-ink hover:underline"
                  >
                    <Upload className="h-4 w-4" strokeWidth={2} />
                    {t('landing.importExisting')}
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/my-resumes')}
                    className="inline-flex items-center gap-1.5 text-ink-700 underline-offset-4 transition-colors hover:text-ink hover:underline"
                  >
                    <FileText className="h-4 w-4" strokeWidth={2} />
                    {t('landing.openMine')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-9">
                <button
                  onClick={() => navigate('/create-new')}
                  className="inline-flex h-11 items-center rounded-md bg-ink px-6 text-base font-medium text-paper transition-colors hover:bg-ink-700"
                >
                  {t('landing.startCreate')}
                </button>
              </div>
            )}
          </motion.div>

          <ResumeSheet t={t} />
        </div>
      </section>

      {/* 「改」：三组真实原句 → 改后。内容即证据，不做图标卡片。 */}
      <section className="border-t border-hairline px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-3xl">
            <h2 className="font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {t('rewrite.title')}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-ink-500">
              {t('rewrite.desc')}
            </p>
          </div>

          <div className="mt-12 max-w-3xl">
            {rewrites.map((item) => (
              <RewriteExample key={item.kind} {...item} />
            ))}
          </div>
        </div>
      </section>

      {/* 「出」：产出规格。像文档的规格说明，左侧标题右侧事实，不做图标卡。 */}
      <section className="border-t border-hairline px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-3xl">
            <h2 className="font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {t('output.title')}
            </h2>
            <p className="mt-4 text-base leading-relaxed text-ink-500">
              {t('output.desc')}
            </p>
          </div>

          <dl className="mt-12 max-w-3xl border-t border-hairline">
            {outputSpec.map((row) => (
              <div
                key={row.label}
                className="grid gap-1 border-b border-hairline py-5 sm:grid-cols-[120px_180px_1fr] sm:items-baseline sm:gap-6"
              >
                <dt className="text-sm text-ink-500">{row.label}</dt>
                <dd className="font-serif text-lg font-bold text-ink">{row.value}</dd>
                <dd className="text-sm leading-relaxed text-ink-500">{row.hint}</dd>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {/* FAQ 区：文档式问答，不做卡片 */}
      <section className="border-t border-hairline px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-3xl">
            <h2 className="font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {t('faq.title')}
            </h2>
            <div className="mt-8 border-t border-hairline">
                {faqItems.map((item, i) => {
                  const open = openFaq === i
                  return (
                    <div key={item.q} className="border-b border-hairline">
                      <button
                        type="button"
                        onClick={() => setOpenFaq(open ? null : i)}
                        aria-expanded={open}
                        className="flex w-full items-center justify-between gap-4 py-5 text-left transition-colors hover:text-ink"
                      >
                        <span className="text-[15px] font-medium text-ink sm:text-base">
                          {item.q}
                        </span>
                        <ChevronRight
                          className={`h-4 w-4 shrink-0 text-ink-400 transition-transform duration-200 ${open ? 'rotate-90' : ''}`}
                        />
                      </button>
                      <AnimatePresence initial={false}>
                        {open && (
                          <motion.div
                            initial={{ height: 0, opacity: 0 }}
                            animate={{ height: 'auto', opacity: 1 }}
                            exit={{ height: 0, opacity: 0 }}
                            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                            className="overflow-hidden"
                          >
                            <p className="pb-5 text-[15px] leading-relaxed text-ink-500">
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
        </div>
      </section>

      {/* 结尾：左对齐一行字 + 一个按钮。不做居中大色块收束。 */}
      <section className="border-t border-hairline px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <h2 className="font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
            {t('cta.title')}
          </h2>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-500">
            {t('cta.desc')}
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-4">
            <button
              onClick={() => navigate('/create-new')}
              className="inline-flex h-11 items-center rounded-md bg-ink px-6 text-base font-medium text-paper transition-colors hover:bg-ink-700"
            >
              {t('landing.startCreate')}
            </button>
            <a
              href={REPO_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-md border border-hairline px-5 text-base font-medium text-ink transition-colors hover:border-paper-300 hover:bg-paper-100"
            >
              <Github className="h-4 w-4" />
              {t('cta.github')}
            </a>
          </div>
        </div>
      </section>

      {/* 底部信息 */}
      <footer className="border-t border-hairline px-6 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 sm:flex-row">
          <div className="flex items-center gap-2.5">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center bg-ink">
              <span className="font-mono text-[10px] font-black italic text-paper">CV</span>
            </div>
            <span className="text-sm font-bold text-ink">{t('nav.brand')}</span>
            <BetaBadge className="-ml-0.5 translate-y-[-5px]" />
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
                    className="absolute bottom-full left-0 mb-2 min-w-[140px] overflow-hidden rounded-lg border border-hairline bg-paper-50 shadow-elev-lg"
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
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink">
                <LogIn className="h-4 w-4 text-paper" strokeWidth={2.5} />
              </span>
              <span className="text-sm font-medium text-ink">{t('nav.login')}</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
