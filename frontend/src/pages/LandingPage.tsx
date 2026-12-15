import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import {
  ChevronRight,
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
  Clock,
  ArrowRight,
  ArrowUp,
  Plus,
  Sparkles,
  Target,
  Wand2,
  MessageSquareText,
  ScanSearch,
  SlidersHorizontal,
  Terminal,
  Copy,
  Check,
  GitBranch,
  MonitorSmartphone,
  PlayCircle,
} from 'lucide-react'
import { useEffect, useState, useRef, useMemo } from 'react'
import type { ReactNode } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { Avatar } from '@/components/Avatar'
import { BrandLogo } from '@/components/BrandLogo'
import { AiSparkIcon, MyResumesIcon } from '@/components/icons/NavIcons'
import { LanguageToggle } from '@/components/LanguageSwitch'
import { BrushFilter, BrushStroke } from '@/components/BrushStroke'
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
      <path d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 4.882-1.98 7.32-1.434C20.49 5.7 16.96 2.188 8.691 2.188zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z" />
    </svg>
  )
}

const REPO_URL = 'https://github.com/wycocoyu/cococv'
const SKILL_GUIDE_URL = `${REPO_URL}#readme`
// 40 秒 Codex 桌面端实拍：读本地仓 → 云端 XeLaTeX → 原位更新分享链接
// 直放同源副本（user-attachments 外链仅在 GitHub 页内动态签发 300s JWT，跨站直连 404，只作回退链接）
const SKILL_DEMO_VIDEO_URL = '/videos/skill-demo.mp4'
const SKILL_DEMO_VIDEO_GITHUB_URL = 'https://github.com/user-attachments/assets/4422d417-f957-4c53-acce-8214cd19273f'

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

/** 首屏右侧的 A4 纸：叠层纸张质感 + LaTeX 精排节选 + 红笔批改痕迹 */
function ResumeSheet({ t }: { t: (k: DictKey) => string }) {
  return (
    <div className="relative mx-auto w-full max-w-[460px]">
      {/* 柔和氛围背光：让白纸与画布产生真实层次感 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-6 rounded-3xl bg-[radial-gradient(circle_at_50%_40%,rgb(var(--ed-brand)/0.09),transparent_68%)]"
      />
      {/* 叠层底纸：轻微偏转营造桌面实体 A4 纸张堆叠感 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 translate-x-2.5 translate-y-2.5 rotate-[1.2deg] rounded-2xl border border-hairline/90 bg-paper-100/90 shadow-elev-xs neo:rounded-none neo:border-black"
      />
      {/* 草稿皮肤：一道笔刷压过纸的右下角 */}
      <BrushStroke className="pointer-events-none absolute -bottom-10 -right-16 hidden h-64 w-[28rem] -rotate-12 text-brand opacity-95 draft:block" />

      <div className="relative overflow-hidden rounded-2xl border border-hairline bg-paper-50 px-7 py-7 shadow-[0_18px_45px_-20px_rgba(10,10,11,0.16),0_2px_6px_rgba(10,10,11,0.04)] sm:px-9 sm:py-8 neo:rounded-none neo:border-2 neo:border-black neo:shadow-[6px_6px_0px_0px_#000000]">
        {/* 顶部纸张微标 */}
        <div className="mb-5 flex items-center justify-between text-[10px] font-medium tracking-[0.08em] text-ink-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-brand" />
            {t('sheet.footerLeft')}
          </span>
          <span className="rounded-full border border-hairline bg-paper-100 px-2 py-0.5 text-[10px] text-ink-500">
            {t('sheet.footerRight')}
          </span>
        </div>

        {/* 抬头 */}
        <div className="border-b-[1.5px] border-ink pb-3.5">
          <div className="flex items-baseline justify-between gap-2">
            <div className="font-serif text-[26px] font-bold leading-tight tracking-tight text-ink">
              {t('sheet.name')}
            </div>
            <span className="text-[11px] font-medium text-ink-500">{t('sheet.grade')}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-ink-500">
            <span className="font-medium text-ink-700">{t('sheet.role')}</span>
            <span aria-hidden="true" className="text-ink-300">·</span>
            <span>zhangsan@example.com</span>
          </div>
        </div>

        {/* 工作经历 */}
        <div className="mt-5">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-ink-500">
            {t('sheet.work')}
          </div>
          <div className="mt-2.5 flex items-baseline justify-between gap-2 text-[12.5px]">
            <span className="font-semibold text-ink">{t('sheet.company')}</span>
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-400">2025.06 — 2025.09</span>
          </div>

          {/* 对比批改区：红笔划掉原句 + 柔和亮显改写句 */}
          <div className="mt-2.5 space-y-2 rounded-xl border border-hairline/80 bg-paper-100/65 p-3">
            <p className="pen-strike text-[12px] leading-relaxed">
              {t('sheet.before')}
            </p>
            <p className="border-l-2 border-brand pl-2.5 text-[12.5px] font-medium leading-relaxed text-ink">
              {t('sheet.after')}
            </p>
            <p className="pen-note flex items-center gap-1.5 pt-0.5 text-[11px] font-medium leading-snug">
              <span aria-hidden="true">↑</span>
              <span>{t('sheet.note')}</span>
            </p>
          </div>
        </div>

        {/* 项目经历 */}
        <div className="mt-5">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-ink-500">
            {t('sheet.project')}
          </div>
          <div className="mt-2 flex items-baseline justify-between gap-2 text-[12.5px]">
            <span className="font-semibold text-ink">{t('sheet.projName')}</span>
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-400">2025.02 — 2025.05</span>
          </div>
          <p className="mt-1.5 text-[12.5px] leading-relaxed text-ink-700">
            {t('sheet.projDesc')}
          </p>
        </div>

        {/* 专业技能：补足真实 A4 简历的视觉完整度 */}
        <div className="mt-5 border-t border-hairline pt-4">
          <div className="text-[10.5px] font-bold uppercase tracking-[0.12em] text-ink-500">
            {t('sheet.skills')}
          </div>
          <p className="mt-1.5 text-[12px] leading-relaxed text-ink-700">
            {t('sheet.skillsVal')}
          </p>
        </div>
      </div>
    </div>
  )
}

/** 「改」的示例卡片：原句 → 改后，红笔批注，三列并排对比 */
function RewriteExample({
  index,
  kind,
  before,
  after,
  note,
  beforeTag,
  afterTag,
}: {
  index: number
  kind: string
  before: string
  after: string
  note: string
  beforeTag: string
  afterTag: string
}) {
  return (
    <article className="flex h-full flex-col rounded-2xl border border-hairline bg-paper-50 p-6 shadow-elev-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-paper-300 hover:shadow-elev-md neo:rounded-none neo:border-2 neo:border-black neo:shadow-[4px_4px_0px_0px_#000000]">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-2 text-xs font-semibold text-ink">
          <span className="font-mono text-[11px] text-brand">0{index + 1}</span>
          <span>{kind}</span>
        </span>
      </div>

      <div className="mt-5 space-y-3 flex-1">
        <div className="rounded-xl bg-paper-100/80 px-3.5 py-3">
          <div className="mb-1 text-[10px] font-medium uppercase tracking-wider text-ink-400">
            {beforeTag}
          </div>
          <p className="pen-strike text-[13.5px] leading-relaxed">{before}</p>
        </div>

        <div className="rounded-xl border border-brand/20 bg-brand-soft/40 px-3.5 py-3">
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-brand-deep">
            {afterTag}
          </div>
          <p className="text-[14px] font-medium leading-relaxed text-ink">{after}</p>
        </div>
      </div>

      <p className="pen-note mt-4 flex items-start gap-1.5 border-t border-hairline pt-3.5 text-xs leading-snug">
        <span aria-hidden="true" className="mt-px">↑</span>
        <span>{note}</span>
      </p>
    </article>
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
        className="inline-flex items-center gap-2 rounded-lg border border-hairline bg-paper-50 px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-brand hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand neo:rounded-none neo:border-2 neo:border-black"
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
  const [hostIndex, setHostIndex] = useState(0)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const host = SKILL_HOSTS[hostIndex]
  const command = host.directory
    ? `mkdir -p ${host.directory} && git clone --depth 1 ${REPO_URL}.git /tmp/cococv && cp -R /tmp/cococv/skills/resume-agent ${host.directory}/`
    : `pip install "git+${REPO_URL}.git" && cococv skill install --harness universal`
  const prompt = t('skills.prompt')

  return (
    <section id="skills-quickstart" aria-labelledby="skills-title" className="scroll-mt-20 border-t border-hairline px-6 py-20 sm:py-24">
      <div className="mx-auto max-w-6xl">
        <div className="max-w-3xl">
          <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-widest text-brand">
            <Terminal aria-hidden="true" className="h-4 w-4" />
            {t('skills.eyebrow')}
          </p>
          <h2 id="skills-title" className="mt-3 font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">{t('skills.title')}</h2>
          <p className="mt-4 text-base leading-relaxed text-ink-500">{t('skills.desc')}</p>
        </div>

        <div className="mt-10 overflow-hidden rounded-2xl border border-hairline bg-paper-50 shadow-elev-xs neo:rounded-none neo:border-2 neo:border-black">
          <div role="tablist" aria-label={t('skills.hostLabel')} className="flex flex-wrap gap-2 border-b border-hairline bg-paper-100/65 p-3">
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
                className={`rounded-lg px-3 py-2.5 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand sm:text-sm neo:rounded-none ${index === hostIndex ? 'bg-brand-soft text-brand-deep ring-1 ring-brand/30' : 'text-ink-500 hover:bg-paper-50 hover:text-ink'}`}
              >
                {t(`skills.host.${id}`)}
              </button>
            ))}
          </div>
          <div className="grid lg:grid-cols-2">
            <div id="skills-install-panel" role="tabpanel" aria-labelledby={`skills-tab-${host.id}`} tabIndex={0} className="min-w-0 p-5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand sm:p-7">
              <h3 className="text-sm font-semibold text-ink">{t('skills.installTitle')}</h3>
              <pre className="my-4 whitespace-pre-wrap break-words rounded-xl border border-hairline bg-paper-100/80 p-4 font-mono text-xs leading-7 text-ink sm:text-sm neo:rounded-none"><code>{command}</code></pre>
              <SkillCopyButton key={command} text={command} label={t('skills.copyCommand')} />
              <p className="mt-4 text-xs leading-relaxed text-ink-500">
                {host.id === 'cli' ? `${t('skills.installPiHint')} ${t('skills.installHint')}` : t('skills.installHint')}
              </p>
            </div>
            <div className="min-w-0 border-t border-hairline bg-paper-100/35 p-5 sm:p-7 lg:border-l lg:border-t-0">
              <h3 className="text-sm font-semibold text-ink">{t('skills.promptTitle')}</h3>
              <div className="my-4 select-text rounded-xl border border-hairline/70 bg-paper-50 px-4 py-3.5 neo:rounded-none">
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
        </div>

        {/* 40 秒实拍演示：preload=metadata 只拉取元数据，不拖慢首屏与手机流量 */}
        <div className="mt-8 grid items-center gap-6 rounded-2xl border border-hairline bg-paper-50 p-5 shadow-elev-xs sm:p-7 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)] neo:rounded-none neo:border-2 neo:border-black">
          <div>
            <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
              <PlayCircle aria-hidden="true" className="h-4 w-4 text-brand" />
              {t('skills.videoTitle')}
            </h3>
            <ol className="mt-4 space-y-3">
              {(['1', '2', '3'] as const).map((n) => (
                <li key={n} className="flex items-center gap-2.5 text-sm leading-relaxed text-ink-600">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-brand-soft font-mono text-[10px] font-semibold text-brand-deep neo:rounded-none neo:border neo:border-black">
                    {n}
                  </span>
                  <span>{t(`skills.videoCaption${n}` as DictKey)}</span>
                </li>
              ))}
            </ol>
            <a
              href={SKILL_DEMO_VIDEO_GITHUB_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex items-center gap-1.5 text-xs font-medium text-brand-deep transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <Github aria-hidden="true" className="h-3.5 w-3.5" />
              <span>{t('skills.videoFallback')}</span>
              <ArrowRight aria-hidden="true" className="h-3 w-3" />
            </a>
          </div>
          <div className="overflow-hidden rounded-xl border border-hairline bg-black shadow-elev-xs neo:rounded-none neo:border-black">
            <video
              className="aspect-video h-auto w-full"
              src={SKILL_DEMO_VIDEO_URL}
              poster="/skill-demo-poster.png"
              controls
              playsInline
              preload="metadata"
            />
          </div>
        </div>

        <ol className="mt-6 grid gap-4 md:grid-cols-3">
          {([
            { step: '1', Icon: GitBranch },
            { step: '2', Icon: ScanSearch },
            { step: '3', Icon: SlidersHorizontal },
          ] as const).map(({ step, Icon }) => (
            <li key={step} className="rounded-2xl border border-hairline bg-paper-50 p-5 neo:rounded-none neo:border-2 neo:border-black">
              <div className="flex items-center justify-between text-brand">
                <Icon aria-hidden="true" className="h-5 w-5" />
                <span className="font-mono text-xs text-ink-400">0{step}</span>
              </div>
              <h3 className="mt-4 text-sm font-semibold text-ink">{t(`skills.step${step}.title`)}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-500">{t(`skills.step${step}.desc`)}</p>
              {step === '3' && (
                <div className="mt-4 flex flex-wrap gap-x-4 gap-y-3 text-xs font-medium text-brand-deep">
                  <Link to="/templates" className="rounded-sm underline underline-offset-4 hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">{t('skills.templates')}</Link>
                  <Link to="/workspace/new" className="inline-flex items-center gap-1 rounded-sm hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">{t('skills.workspace')}<ArrowRight aria-hidden="true" className="h-3.5 w-3.5" /></Link>
                  <a
                    href={SKILL_GUIDE_URL}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-sm hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    {t('skills.githubGuide')}
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}
            </li>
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
  const [openFaq, setOpenFaq] = useState<number | null>(0)
  const [heroInput, setHeroInput] = useState('')
  const [heroImages, setHeroImages] = useState<File[]>([])
  const [previewExample, setPreviewExample] = useState<{ src: string; title: string; sub: string } | null>(null)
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
  const handleHeroPaste = (e: React.ClipboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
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
                  className="inline-flex items-center rounded-full border border-hairline bg-paper-100/90 px-3 py-1 text-xs font-medium text-ink-700"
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
    <div className="ed-canvas min-h-screen font-hero text-ink antialiased selection:bg-brand-soft selection:text-ink">
      <BrushFilter />
      {/* 顶部导航 */}
      <nav className="fixed left-0 right-0 top-0 z-50 border-b border-hairline/70 bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
          <button
            type="button"
            className="group flex min-w-0 shrink-0 cursor-pointer items-center rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            onClick={() => navigate('/')}
          >
            <BrandLogo size="md" />
          </button>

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
            <a
              href="#skills-quickstart"
              className="hidden h-8 items-center gap-1.5 rounded-md px-2 text-ink-500 transition-colors hover:bg-paper-100 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:flex"
              title={t('skills.jump')}
              aria-label={t('skills.jump')}
            >
              <Terminal className="h-4 w-4 shrink-0" />
              <span className="hidden text-xs font-medium lg:inline">{t('skills.jump')}</span>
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
                <AiSparkIcon active className="h-[17px] w-[17px] text-brand" />
                <span>{t('nav.agent')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => navigate('/my-resumes')}
              className="inline-flex h-8 items-center justify-center gap-1.5 rounded-full bg-brand px-4 text-xs font-medium text-white shadow-sm transition-colors hover:bg-brand-deep focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 neo:rounded-none"
            >
              <MyResumesIcon active className="h-[15px] w-[15px]" />
              {t('nav.myResumes')}
            </button>
          </div>
        </div>
      </nav>

      {/* 首屏：参考 Clico / ToneBird 的居中工作室首屏——轻盈无压、一眼入戏 */}
      <section className="relative overflow-hidden px-6 pb-20 pt-28 sm:pt-32 lg:pb-24 lg:pt-36">
        <div className="relative mx-auto max-w-6xl">
          <motion.div {...heroIn} className="mx-auto max-w-3xl text-center">
            <h1 className="font-serif text-[2.45rem] font-normal leading-[1.14] tracking-[-0.03em] text-ink sm:text-[3.25rem] lg:text-[3.6rem]">
              {t('landing.title1')}
              {t('landing.title2') ? (
                <>
                  <br />
                  {t('landing.title2')}
                </>
              ) : null}
            </h1>

            <p className="mx-auto mt-4 max-w-2xl whitespace-pre-wrap text-[15px] leading-relaxed text-ink-500 sm:text-[16px]">
              {t('landing.sub')}
            </p>

            {agentEnabled ? (
              <div className="mx-auto mt-7 max-w-[640px]">
                {heroImages.length > 0 && (
                  <div className="mb-2.5 flex flex-wrap justify-center gap-2">
                    {heroImages.map((file, i) => (
                      <div key={i} className="relative h-14 w-14 overflow-hidden rounded-xl border border-hairline shadow-elev-xs">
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

                {/* Clico 风格居中药丸输入条 */}
                <form
                  onSubmit={handleHeroSubmit}
                  className="flex items-center gap-2 rounded-full border border-hairline bg-paper-50 p-1.5 pl-2.5 shadow-[0_8px_30px_-14px_rgba(15,23,42,0.14),0_1px_3px_rgba(15,23,42,0.04)] transition-all focus-within:border-[#4454E8]/60 focus-within:ring-4 focus-within:ring-[#4454E8]/10 neo:rounded-none neo:border-2 neo:border-black neo:shadow-[4px_4px_0px_0px_#000000]"
                >
                  <button
                    type="button"
                    onClick={() => navigate('/create-new')}
                    title={t('landing.importExisting')}
                    aria-label={t('landing.importExisting')}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-ink-400 transition-colors hover:bg-paper-100 hover:text-ink"
                  >
                    <Plus className="h-4 w-4" strokeWidth={2} />
                  </button>
                  <input
                    type="text"
                    value={heroInput}
                    onChange={(e) => setHeroInput(e.target.value)}
                    onPaste={handleHeroPaste}
                    placeholder={t('landing.placeholder')}
                    className="h-10 min-w-0 flex-1 bg-transparent px-1 text-[15px] text-ink placeholder:text-ink-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    aria-label={t('landing.start')}
                    disabled={!heroInput.trim() && heroImages.length === 0}
                    className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#4454E8] text-white shadow-sm transition-all hover:bg-[#3544D6] disabled:cursor-not-allowed disabled:opacity-40 neo:rounded-none"
                  >
                    <ArrowUp className="h-4 w-4" strokeWidth={2.25} />
                  </button>
                </form>

                <div className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-[13px] text-ink-500 lg:-mx-20">
                  <a
                    href="#skills-quickstart"
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 text-brand transition-colors hover:bg-paper-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    <Terminal aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                    <span>{t('skills.jump')}</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => startWithText(heroChips[0]?.label || t('landing.chipFreshman'))}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 transition-colors hover:bg-paper-100 hover:text-ink"
                  >
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                    <span>{t('landing.stripBuild')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/create-new')}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 transition-colors hover:bg-paper-100 hover:text-ink"
                  >
                    <Upload className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                    <span>{t('landing.stripImport')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={startJdOptimize}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 transition-colors hover:bg-paper-100 hover:text-ink"
                  >
                    <Target className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                    <span>{t('landing.stripJd')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => startWithText(t('landing.chipQuantify'))}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 transition-colors hover:bg-paper-100 hover:text-ink"
                  >
                    <Wand2 className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                    <span>{t('landing.stripQuantify')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/templates')}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 transition-colors hover:bg-paper-100 hover:text-ink"
                  >
                    <LayoutGrid className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                    <span>{t('landing.stripTemplates')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('/my-resumes')}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-1 transition-colors hover:bg-paper-100 hover:text-ink"
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0 text-ink-400" />
                    <span>{t('landing.stripLatex')}</span>
                  </button>
                </div>
              </div>
            ) : (
              // 网页 Agent 默认隐藏后，首屏承接「在线工作台」与「本地 Agent Skills」两条主线
              <div className="mx-auto mt-8 grid max-w-[760px] gap-4 text-left sm:grid-cols-2">
                <div className="flex flex-col rounded-2xl border border-hairline bg-paper-50 p-5 shadow-elev-xs neo:rounded-none neo:border-2 neo:border-black">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[#EEF0FF] text-[#4454E8] neo:rounded-none">
                      <MonitorSmartphone aria-hidden="true" className="h-4 w-4" />
                    </span>
                    {t('landing.laneWorkspaceTitle')}
                  </div>
                  <p className="mt-3 flex-1 text-[13px] leading-relaxed text-ink-500">{t('landing.laneWorkspaceDesc')}</p>
                  <button
                    type="button"
                    onClick={() => navigate('/create-new')}
                    className="mt-4 inline-flex h-10 items-center justify-center gap-1.5 rounded-full bg-[#4454E8] px-5 text-sm font-medium text-white transition-colors hover:bg-[#3544D6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 neo:rounded-none"
                  >
                    {t('landing.laneWorkspaceCta')}
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="flex flex-col rounded-2xl border border-hairline bg-paper-50 p-5 shadow-elev-xs neo:rounded-none neo:border-2 neo:border-black">
                  <div className="flex items-center gap-2 text-sm font-semibold text-ink">
                    <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-brand-soft text-brand neo:rounded-none">
                      <Terminal aria-hidden="true" className="h-4 w-4" />
                    </span>
                    {t('landing.laneSkillsTitle')}
                  </div>
                  <p className="mt-3 flex-1 text-[13px] leading-relaxed text-ink-500">{t('landing.laneSkillsDesc')}</p>
                  <a
                    href="#skills-quickstart"
                    className="mt-4 inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-hairline bg-paper-50 px-5 text-sm font-medium text-brand-deep transition-colors hover:border-brand hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand neo:rounded-none neo:border-black"
                  >
                    {t('landing.laneSkillsCta')}
                    <ArrowRight aria-hidden="true" className="h-3.5 w-3.5" />
                  </a>
                </div>
              </div>
            )}
          </motion.div>

          {/* 真实 XeLaTeX 高清一页纸实拍陈列台（随中英文切换对应实拍图 + 灵动漂浮与手绘引导细节） */}
          <div className="relative mt-14 pt-6">
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-x-8 bottom-0 top-12 bg-[conic-gradient(rgb(var(--ed-ink)/0.028)_90deg,transparent_90deg_180deg,rgb(var(--ed-ink)/0.028)_180deg_270deg,transparent_270deg)] [background-size:28px_28px] [mask-image:radial-gradient(ellipse_82%_78%_at_50%_60%,black,transparent_88%)]"
            />

            {/* Clico 风格轻盈手绘弧线箭头：从左上轻指向中央精选简历 */}
            <svg
              aria-hidden="true"
              viewBox="0 0 110 56"
              fill="none"
              className="pointer-events-none absolute -top-2 left-[26%] z-20 hidden h-11 w-24 text-[#4454E8]/75 lg:block"
            >
              <motion.path
                d="M6 12C34 4 68 8 98 34"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeDasharray="3 4"
                initial={reduceMotion ? false : { pathLength: 0, opacity: 0 }}
                animate={{ pathLength: 1, opacity: 1 }}
                transition={{ duration: 0.9, delay: 0.25, ease: 'easeOut' }}
              />
              <motion.path
                d="M90 36L100 35L97 25"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ duration: 0.3, delay: 0.9 }}
              />
            </svg>

            <div className="relative mx-auto grid max-w-6xl items-end gap-6 md:grid-cols-3 lg:gap-7">
              {([
                {
                  src: `/examples/latex-example-backend${imgSuffix}.png`,
                  title: t('landing.ex1Title'),
                  sub: t('landing.ex1Sub'),
                  featured: false,
                  baseRotate: -2.2,
                  floatY: [0, -5, 0],
                  floatDuration: 5.4,
                  delay: 0.08,
                },
                {
                  src: `/examples/latex-example-ai-agent${imgSuffix}.png`,
                  title: t('landing.ex2Title'),
                  sub: t('landing.ex2Sub'),
                  featured: true,
                  baseRotate: 0,
                  floatY: [0, -7, 0],
                  floatDuration: 4.8,
                  delay: 0,
                },
                {
                  src: `/examples/latex-example-frontend${imgSuffix}.png`,
                  title: t('landing.ex3Title'),
                  sub: t('landing.ex3Sub'),
                  featured: false,
                  baseRotate: 2.2,
                  floatY: [0, -5, 0],
                  floatDuration: 5.8,
                  delay: 0.16,
                },
              ]).map((ex) => (
                <motion.div
                  key={ex.src}
                  initial={reduceMotion ? false : { opacity: 0, y: 20, rotate: ex.baseRotate }}
                  animate={
                    reduceMotion
                      ? { opacity: 1, y: ex.featured ? 0 : 12, rotate: ex.baseRotate }
                      : {
                          opacity: 1,
                          y: ex.featured ? ex.floatY : ex.floatY.map((v) => v + 14),
                          rotate: ex.baseRotate,
                        }
                  }
                  transition={
                    reduceMotion
                      ? { duration: 0.2 }
                      : {
                          opacity: { duration: 0.55, delay: ex.delay },
                          y: {
                            duration: ex.floatDuration,
                            repeat: Infinity,
                            ease: 'easeInOut',
                            delay: ex.delay,
                          },
                        }
                  }
                  whileHover={reduceMotion ? undefined : { y: ex.featured ? -10 : 2, rotate: 0, scale: 1.015 }}
                  className={`relative ${ex.featured ? 'z-10' : ''}`}
                >
                  {ex.featured && (
                    <motion.span
                      animate={reduceMotion ? undefined : { y: [0, -3, 0] }}
                      transition={{ duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                      className="pointer-events-none absolute -top-3.5 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-[#4454E8] px-3 py-1 text-[11px] font-medium text-white shadow-md"
                    >
                      <Sparkles className="h-3 w-3" />
                      {t('landing.showcaseTag')}
                    </motion.span>
                  )}
                  <button
                    type="button"
                    onClick={() => setPreviewExample({ src: ex.src, title: ex.title, sub: ex.sub })}
                    title={t('landing.previewHint')}
                    className={`group block w-full overflow-hidden rounded-2xl border bg-paper-50 text-left transition-all duration-300 neo:rounded-none neo:border-2 neo:border-black ${
                      ex.featured
                        ? 'border-[#4454E8]/35 shadow-[0_24px_56px_-22px_rgba(68,84,232,0.28),0_4px_12px_rgba(15,23,42,0.06)] ring-1 ring-[#4454E8]/10'
                        : 'border-hairline shadow-[0_18px_40px_-20px_rgba(15,23,42,0.16)] hover:border-[#4454E8]/40'
                    }`}
                  >
                    <div className="relative aspect-[210/274] w-full overflow-hidden bg-white">
                      <img
                        src={ex.src}
                        alt={ex.title}
                        loading="eager"
                        className="h-full w-full object-cover object-top transition-transform duration-500 group-hover:scale-[1.02]"
                      />
                    </div>
                    <div className="border-t border-hairline/80 bg-paper-50 px-4 py-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-ink group-hover:text-[#4454E8]">
                          {ex.title}
                        </span>
                        <span className="rounded-full bg-paper-100 px-2 py-0.5 text-[10px] font-medium text-ink-500">
                          XeLaTeX · 1P
                        </span>
                      </div>
                      <p className="mt-0.5 truncate text-xs text-ink-500">{ex.sub}</p>
                    </div>
                  </button>
                </motion.div>
              ))}
            </div>

            {/* Clico 风格首屏底部灵动主按钮 + 虚线外框与手绘弧线 */}
            <div className="relative mt-12 flex items-center justify-center">
              <svg
                aria-hidden="true"
                viewBox="0 0 84 48"
                fill="none"
                className="pointer-events-none mr-3 hidden h-10 w-16 text-ink-400 sm:block"
              >
                <path
                  d="M6 6C16 28 42 36 74 34"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                />
                <path
                  d="M66 28L75 34L67 41"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <button
                type="button"
                onClick={() => navigate('/create-new')}
                className="group inline-flex items-center gap-2.5 rounded-2xl border border-dashed border-[#4454E8]/45 bg-[#4454E8] px-7 py-3.5 text-base font-medium text-white shadow-[0_14px_32px_-12px_rgba(68,84,232,0.55)] ring-4 ring-[#4454E8]/10 transition-all duration-200 hover:-translate-y-0.5 hover:bg-[#3544D6] hover:shadow-[0_18px_38px_-12px_rgba(68,84,232,0.65)] neo:rounded-none"
              >
                <span>{t('landing.tryNowCta')}</span>
                <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-1" />
              </button>
            </div>
          </div>

          {/* 真实 XeLaTeX 高清实拍放大预览 Lightbox */}
          <AnimatePresence>
            {previewExample && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16 }}
                className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm sm:p-6"
                onClick={() => setPreviewExample(null)}
              >
                <motion.div
                  initial={{ opacity: 0, scale: 0.96, y: 8 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.96, y: 8 }}
                  transition={{ duration: 0.18 }}
                  className="relative flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-hairline bg-paper-50 shadow-2xl"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between gap-4 border-b border-hairline px-5 py-3.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-ink">{previewExample.title}</div>
                      <div className="truncate text-xs text-ink-500">{previewExample.sub}</div>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewExample(null)
                          navigate('/templates')
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-full bg-[#4454E8] px-3.5 text-xs font-medium text-white transition-colors hover:bg-[#3544D6]"
                      >
                        <span>{t('landing.useTemplate')}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setPreviewExample(null)}
                        aria-label={t('common.close')}
                        className="rounded-full p-1.5 text-ink-400 transition-colors hover:bg-paper-100 hover:text-ink"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                  <div className="flex-1 overflow-y-auto bg-paper-100/80 p-4 sm:p-6">
                    <img
                      src={previewExample.src}
                      alt={previewExample.title}
                      className="mx-auto w-full max-w-[680px] rounded-lg border border-hairline bg-white shadow-md"
                    />
                  </div>
                </motion.div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </section>

      <SkillQuickstart />

      {/* 「改」：三组真实原句 → 改后，柔和灰底三列卡片对比 */}
      <section className="border-y border-hairline bg-paper-100/65 px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-2xl">
            <h2 className="font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {t('rewrite.title')}
            </h2>
            <p className="mt-3 whitespace-pre-wrap text-base leading-relaxed text-ink-500">
              {t('rewrite.desc')}
            </p>
          </div>

          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {rewrites.map((item, idx) => (
              <RewriteExample
                key={item.kind}
                index={idx}
                {...item}
                beforeTag={t('rewrite.beforeTag')}
                afterTag={t('rewrite.afterTag')}
              />
            ))}
          </div>
        </div>
      </section>

      {/* 核心能力矩阵（源自 README 六大模块） */}
      <section className="px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="max-w-2xl">
            <h2 className="font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {t('cap.title')}
            </h2>
            <p className="mt-3 whitespace-pre-wrap text-base leading-relaxed text-ink-500">
              {t('cap.desc')}
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {([
              { key: '6', Icon: Terminal },
              { key: '1', Icon: Sparkles },
              { key: '2', Icon: MessageSquareText },
              { key: '3', Icon: ScanSearch },
              { key: '4', Icon: Wand2 },
              { key: '5', Icon: SlidersHorizontal },
            ] as const).map(({ key, Icon }) => (
              <div
                key={key}
                className="group rounded-2xl border border-hairline bg-paper-50 p-6 shadow-elev-xs transition-all duration-200 hover:-translate-y-0.5 hover:border-[#4454E8]/35 hover:shadow-elev-md neo:rounded-none neo:border-2 neo:border-black"
              >
                <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#EEF0FF] text-[#4454E8] transition-transform duration-200 group-hover:scale-105 neo:rounded-none">
                  <Icon className="h-5 w-5" strokeWidth={1.85} />
                </div>
                <h3 className="mt-4 text-[15.5px] font-semibold text-ink">
                  {t(`cap.${key}.title` as DictKey)}
                </h3>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-ink-500">
                  {t(`cap.${key}.desc` as DictKey)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 「出」：左侧产出规格 2x2 卡片 + 右侧真实模板微缩画廊 */}
      <section className="border-t border-hairline px-6 py-20 sm:py-24">
        <div className="mx-auto grid max-w-6xl items-center gap-12 lg:grid-cols-[1.1fr_1fr] lg:gap-16">
          <div>
            <h2 className="font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {t('output.title')}
            </h2>
            <p className="mt-3 max-w-lg text-base leading-relaxed text-ink-500">
              {t('output.desc')}
            </p>

            <dl className="mt-8 grid gap-4 sm:grid-cols-2">
              {outputSpec.map((row) => (
                <div
                  key={row.label}
                  className="rounded-xl border border-hairline bg-paper-50 p-4 shadow-elev-xs neo:rounded-none neo:border-2 neo:border-black"
                >
                  <dt className="text-xs font-medium text-ink-400">{row.label}</dt>
                  <dd className="mt-1.5 font-serif text-xl font-bold text-ink">{row.value}</dd>
                  <dd className="mt-1 text-xs leading-relaxed text-ink-500">{row.hint}</dd>
                </div>
              ))}
            </dl>

            <div className="mt-7">
              <button
                type="button"
                onClick={() => navigate('/templates')}
                className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-deep transition-colors hover:text-brand"
              >
                <span>{t('landing.browseTemplates')}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* 真实模板缩略图展台 */}
          <div className="rounded-2xl border border-hairline bg-paper-100/70 p-6 sm:p-8 neo:rounded-none neo:border-2 neo:border-black">
            <div className="grid grid-cols-3 gap-4">
              {([
                { type: 'latex' as const, label: t('landing.tplLatex'), active: true },
                { type: 'asu-tech' as const, label: t('landing.tplTech'), active: false },
                { type: 'swiss-single' as const, label: t('landing.tplMinimal'), active: false },
              ]).map((tpl) => (
                <button
                  key={tpl.type}
                  type="button"
                  onClick={() => navigate('/templates')}
                  className="group flex flex-col items-center rounded-xl border border-hairline bg-paper-50 px-3 py-5 shadow-elev-xs transition-all duration-200 hover:-translate-y-1 hover:border-brand/50 hover:shadow-elev-md neo:rounded-none neo:border-black"
                >
                  <div className="flex h-[132px] items-center justify-center overflow-hidden">
                    <div className="scale-[1.65] origin-center transition-transform duration-200 group-hover:scale-[1.72]">
                      <TemplateThumbnail type={tpl.type} isActive={tpl.active} />
                    </div>
                  </div>
                  <span className="mt-3 text-xs font-medium text-ink-700 group-hover:text-brand-deep">
                    {tpl.label}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FAQ 区：双栏平衡排版 */}
      <section className="border-t border-hairline bg-paper-100/45 px-6 py-20 sm:py-24">
        <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[300px_1fr] lg:gap-16">
          <div>
            <h2 className="font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
              {t('faq.title')}
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-ink-500">
              {t('landing.faqHint')}
            </p>
          </div>

          <div className="divide-y divide-hairline overflow-hidden rounded-2xl border border-hairline bg-paper-50 neo:rounded-none neo:border-2 neo:border-black">
            {faqItems.map((item, i) => {
              const open = openFaq === i
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(open ? null : i)}
                    aria-expanded={open}
                    className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-paper-100/60"
                  >
                    <span className="text-[15px] font-medium text-ink sm:text-base">
                      {item.q}
                    </span>
                    <ChevronRight
                      className={`h-4 w-4 shrink-0 text-ink-400 transition-transform duration-200 ${open ? 'rotate-90 text-brand' : ''}`}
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
                        <div className="px-6 pb-5 text-[14.5px] leading-relaxed text-ink-500">
                          {item.a}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            })}
          </div>
        </div>
      </section>

      {/* 结尾 CTA：克制的圆角卡片横排收束 */}
      <section className="px-6 py-20 sm:py-24">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl border border-hairline bg-paper-100/80 px-7 py-10 sm:px-12 sm:py-12 lg:flex-row lg:items-center neo:rounded-none neo:border-2 neo:border-black neo:shadow-[4px_4px_0px_0px_#000000]">
            <div>
              <h2 className="font-serif text-2xl font-bold tracking-tight text-ink sm:text-3xl">
                {t('cta.title')}
              </h2>
              <p className="mt-2.5 max-w-xl text-base leading-relaxed text-ink-500">
                {t('cta.desc')}
              </p>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-3">
              <button
                onClick={() => navigate('/create-new')}
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-brand px-6 text-sm font-medium text-white shadow-sm transition-colors hover:bg-brand-deep neo:rounded-none"
              >
                <span>{t('landing.startCreate')}</span>
                <ArrowRight className="h-4 w-4" />
              </button>
              <a
                href={REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-11 items-center gap-2 rounded-lg border border-hairline bg-paper-50 px-5 text-sm font-medium text-ink transition-colors hover:border-paper-300 hover:bg-paper-100 neo:rounded-none neo:border-black"
              >
                <Github className="h-4 w-4" />
                {t('cta.github')}
              </a>
            </div>
          </div>
        </div>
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
