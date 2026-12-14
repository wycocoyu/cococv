import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Download, Copy, Check, ZoomIn, ZoomOut, Maximize2, FileText, Eye, Calendar, RefreshCw, Edit3 } from 'lucide-react'
import { cn } from '../lib/utils'
import { PDFViewerSelector } from '../components/PDFEditor/PDFViewerSelector'
import { renderPDFStream } from '../services/api'
import { saveAs } from 'file-saver'
import type { ResumeData } from './Workspace/v2/types'
import { getDirectApiBaseUrl, useRuntimeFeatures } from '@/lib/runtimeEnv'
import { useAuth } from '@/contexts/AuthContext'
import { useLocale } from '@/contexts/LocaleContext'
import { saveResume, setCurrentResumeId } from '@/services/resumeStorage'
import { toast } from '@/lib/toast'

interface SharedResume {
  success: boolean
  data: ResumeData
  name: string
  expires_at: string
  views: number
}

// A4 宽度 595px，预留横向 padding 后按视口宽度自适应缩放，窄屏手机避免右侧裁切。
function computeInitialZoom(): number {
  // boundary: SSR / 测试环境可能没有 window 或 innerWidth
  const vw = typeof window === 'undefined' ? 1024 : window.innerWidth
  if (!vw || vw >= 640) return 100
  return Math.max(50, Math.min(100, Math.floor(((vw - 32) / 595) * 100)))
}

export default function SharePage() {
  const { shareId } = useParams<{ shareId: string }>()
  const navigate = useNavigate()
  const { isAuthenticated, loading: authLoading, openModal } = useAuth()
  const { t } = useLocale()
  const { authEnabled } = useRuntimeFeatures()
  const [resume, setResume] = useState<SharedResume | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [importing, setImporting] = useState(false)
  const [pdfBlob, setPdfBlob] = useState<Blob | null>(null)
  const [pdfLoading, setPdfLoading] = useState(false)
  const [pdfProgress, setPdfProgress] = useState('')
  const [zoom, setZoom] = useState(computeInitialZoom)
  // 按 shareId 维度记录已尝试过的自动 PDF 加载，防止失败后 pdfLoading 复位
  // 导致 useEffect 无限重入；手动点击按钮（handleRenderPDF）不走此闸，仍可重试。
  const autoRenderTriedRef = useRef<string | null>(null)
  const pdfPrefetchTriedRef = useRef<string | null>(null)
  const pdfPrefetchPromiseRef = useRef<{ shareId: string; promise: Promise<Blob | null> } | null>(null)

  useEffect(() => {
    const fetchSharedResume = async () => {
      try {
        // 与匿名可用的 /pdf 同源直连：分享元数据无需 auth cookie，不绕 auth-web 代理
        const response = await fetch(`${getDirectApiBaseUrl()}/api/resume/share/${shareId}`)
        
        if (!response.ok) {
          if (response.status === 404) {
            setError(t('share.notFound'))
          } else {
            setError(t('share.loadFail'))
          }
          return
        }

        const data = await response.json()
        setResume(data)
      } catch (err) {
        console.error('获取分享简历失败:', err)
        setError(t('share.loadRetry'))
      } finally {
        setLoading(false)
      }
    }

    if (shareId) {
      fetchSharedResume()
    }
  }, [shareId, t])

  // 优先直连 (share_id, content_hash) 缓存 PDF 端点：命中时秒回二进制，
  // 跳过整个 SSE 流式编译与 hex/base64 解码；未命中或失败再回退流式渲染。
  const fetchCachedSharePdf = useCallback(async (): Promise<Blob | null> => {
    // boundary: 缓存探测接口，任何失败（404/编译失败/网络错误）都回退流式渲染路径
    if (!shareId) return null
    try {
      const resp = await fetch(`${getDirectApiBaseUrl()}/api/resume/share/${shareId}/pdf`, {
        headers: { Accept: 'application/pdf' },
      })
      if (!resp.ok) return null
      const blob = await resp.blob()
      if (blob.size === 0 || !blob.type.includes('pdf')) return null
      return blob
    } catch {
      return null
    }
  }, [shareId])

  const renderPdfViaStream = useCallback(async () => {
    if (!resume?.data) return
    const { convertToBackendFormat } = await import('./Workspace/v2/utils/convertToBackend')
    const backendData = convertToBackendFormat(resume.data)
    setPdfProgress(t('share.rendering'))
    const blob = await renderPDFStream(
      // boundary: 后端渲染请求体为宽松 JSON（Resume 类型是 LaTeX 视图模型），与既有 usePDFOperations 同一契约
      backendData as any,
      backendData.sectionOrder,
      (p) => setPdfProgress(p),
      () => setPdfProgress(t('share.renderDone')),
      (err) => setPdfProgress(t('share.renderErr', { err }))
    )
    setPdfBlob(blob)
    setPdfProgress('')
  }, [resume?.data, t])

  useEffect(() => {
    if (!shareId) return
    if (authEnabled && authLoading) return
    if (authEnabled && !isAuthenticated) return
    if (pdfPrefetchTriedRef.current === shareId) return
    pdfPrefetchTriedRef.current = shareId
    let cancelled = false
    const promise = fetchCachedSharePdf()
    pdfPrefetchPromiseRef.current = { shareId, promise }
    void promise.then((blob) => {
      if (!cancelled && blob) {
        setPdfBlob(blob)
        setPdfProgress('')
      }
    })
    return () => {
      cancelled = true
    }
  }, [shareId, authEnabled, authLoading, isAuthenticated, fetchCachedSharePdf])

  const resolveAndRenderPdf = useCallback(async (cachedPromise: Promise<Blob | null>) => {
    if (!resume?.data) return
    if (authEnabled && !isAuthenticated) {
      setPdfProgress(t('share.loginPrompt'))
      openModal('login')
      return
    }

    setPdfLoading(true)
    setPdfProgress(t('share.preparing'))

    try {
      const cached = await cachedPromise
      if (cached) {
        setPdfBlob(cached)
        setPdfProgress('')
        return
      }
      await renderPdfViaStream()
    } catch (error) {
      console.error('渲染 PDF 失败:', error)
      setPdfProgress(t('share.renderFail', { err: (error as Error).message }))
    } finally {
      setPdfLoading(false)
    }
  }, [authEnabled, isAuthenticated, openModal, renderPdfViaStream, resume?.data, t])

  const handleRenderPDF = useCallback(async () => {
    pdfPrefetchPromiseRef.current = null
    await resolveAndRenderPdf(fetchCachedSharePdf())
  }, [fetchCachedSharePdf, resolveAndRenderPdf])

  useEffect(() => {
    if (!shareId) return
    if (authEnabled && authLoading) return
    if (authEnabled && !isAuthenticated) {
      setPdfProgress(t('share.loginPrompt'))
      return
    }
    if (!resume?.data || pdfBlob || pdfLoading) return
    if (autoRenderTriedRef.current === shareId) return
    autoRenderTriedRef.current = shareId
    const inFlight =
      pdfPrefetchPromiseRef.current?.shareId === shareId
        ? pdfPrefetchPromiseRef.current.promise
        : fetchCachedSharePdf()
    void resolveAndRenderPdf(inFlight)
  }, [shareId, authEnabled, authLoading, fetchCachedSharePdf, isAuthenticated, pdfBlob, pdfLoading, resolveAndRenderPdf, resume?.data, t])

  // 清理文件名：去除首尾空格，将多个连续空格替换为单个空格
  const cleanFileName = (name: string | undefined): string => {
    if (!name) return '简历'
    return name.trim().replace(/\s+/g, ' ')
  }

  const handleDownloadPDF = useCallback(() => {
    if (!pdfBlob || !resume) return
    
    const name = cleanFileName(resume.name)
    const date = new Date().toISOString().split('T')[0]
    const filename = `${name}_简历_${date}.pdf`
    
    try {
      const file = new File([pdfBlob], filename, { type: 'application/pdf' })
      saveAs(file, filename)
    } catch (error) {
      setPdfProgress(`下载失败: ${(error as Error).message}`)
    }
  }, [pdfBlob, resume])

  const handleImportToWorkspace = useCallback(async () => {
    if (!resume?.data || importing) return
    setImporting(true)
    try {
      const saved = await saveResume(resume.data)
      setCurrentResumeId(saved.id)
      toast.success(
        isAuthenticated ? '已导入工作台并保存到云端' : '已保存到本机浏览器，正在打开工作台'
      )
      navigate(`/workspace/${saved.id}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : '导入工作台失败，请重试')
    } finally {
      setImporting(false)
    }
  }, [importing, isAuthenticated, navigate, resume?.data])

  const handleCopyLink = async () => {
    const currentUrl = window.location.href
    try {
      // 优先使用 Clipboard API
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(currentUrl)
      } else {
        // 备用方案：使用临时文本框
        const textArea = document.createElement('textarea')
        textArea.value = currentUrl
        textArea.style.position = 'fixed'
        textArea.style.left = '-9999px'
        textArea.style.top = '-9999px'
        document.body.appendChild(textArea)
        textArea.focus()
        textArea.select()
        document.execCommand('copy')
        document.body.removeChild(textArea)
      }
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      console.error('复制失败:', error)
      prompt('请手动复制链接:', currentUrl)
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center ed-canvas text-ink">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-brand mx-auto mb-4"></div>
          <p className="text-ink-500">{t('common.loading')}</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center ed-canvas text-ink">
        <div className="text-center p-8 ed-card">
          <h2 className="font-serif text-2xl font-bold text-ink mb-2">{t('share.loadFail')}</h2>
          <p className="text-ink-500">{error}</p>
        </div>
      </div>
    )
  }

  if (!resume) {
    return null
  }

  return (
    <div className="w-full h-screen flex flex-col ed-canvas text-ink">
      {/* 顶部工具栏 - 居中布局 */}
      <div className="flex flex-col items-center justify-center px-6 py-4 bg-paper-50/90 backdrop-blur-md border-b border-hairline shadow-elev-xs neo:border-black">
        {/* 标题 */}
        <h1 className="font-serif text-xl font-bold text-ink">{resume.name}</h1>
        
        {/* 信息和按钮 */}
        <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 mt-2">
          <span className="flex items-center gap-1 text-xs text-ink-500">
            <Eye className="w-3.5 h-3.5" />
            {resume.views}
          </span>
          <span className="text-ink-300">•</span>
          <span className="flex items-center gap-1 text-xs text-ink-500">
            <Calendar className="w-3.5 h-3.5" />
            {new Date(resume.expires_at).toLocaleDateString()}
          </span>
          <span className="text-ink-300">•</span>
          
          {/* 复制链接按钮 */}
          <button
            onClick={handleCopyLink}
            className={cn(
              'px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-medium neo:rounded-none neo:border neo:border-black',
              'transition-all duration-200',
              copied
                ? 'bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400'
                : 'bg-paper-100 text-ink-700 hover:bg-paper-200'
            )}
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                {t('share.copied')}
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                {t('share.copyLink')}
              </>
            )}
          </button>

          <button
            onClick={handleImportToWorkspace}
            disabled={importing}
            className={cn(
              'px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-medium neo:rounded-none neo:border neo:border-black',
              'bg-emerald-600 text-white hover:bg-emerald-700',
              'disabled:opacity-50 disabled:cursor-not-allowed',
              'transition-all duration-200'
            )}
          >
            <Edit3 className="w-3.5 h-3.5" />
            {importing ? t('common.loading') : isAuthenticated ? t('share.importEdit') : t('share.saveLocalEdit')}
          </button>

          {authEnabled && !isAuthenticated ? (
            <button
              onClick={() => openModal('login')}
              className={cn(
                'px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-medium neo:rounded-none neo:border neo:border-black',
                'bg-brand text-white hover:bg-brand-deep',
                'transition-all duration-200'
              )}
            >
              {t('share.loginToDownload')}
            </button>
          ) : !pdfBlob && !pdfLoading ? (
            <button
              onClick={handleRenderPDF}
              className={cn(
                'px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-medium neo:rounded-none neo:border neo:border-black',
                'bg-brand text-white hover:bg-brand-deep',
                'transition-all duration-200'
              )}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              PDF
            </button>
          ) : null}

          {/* 下载 PDF 按钮 */}
          <button
            onClick={handleDownloadPDF}
            disabled={!pdfBlob || pdfLoading}
            className={cn(
              'px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-xs font-medium neo:rounded-none neo:border neo:border-black',
              'bg-brand text-white',
              'hover:bg-brand-deep',
              'disabled:opacity-50 disabled:cursor-not-allowed',
              'transition-all duration-200'
            )}
          >
            <Download className="w-3.5 h-3.5" />
            {t('share.downloadPdf')}
          </button>
        </div>
      </div>

      {/* PDF 预览区域 */}
      <div className="flex-1 min-h-0 flex flex-col bg-paper-100/70 overflow-hidden">
        {/* 缩放控制 */}
        <div className="flex justify-center pt-4 pb-3 shrink-0">
          <div className="flex items-center gap-1 bg-paper-50/90 backdrop-blur-sm rounded-xl px-2 py-1 border border-hairline neo:rounded-none neo:border-black">
            <button
              onClick={() => setZoom((z) => Math.max(50, z - 10))}
              className="p-2 rounded-lg hover:bg-paper-100 transition-colors text-ink-700"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="text-sm font-medium text-ink-700 min-w-[4ch] text-center tabular-nums">
              {zoom}%
            </span>
            <button
              onClick={() => setZoom((z) => Math.min(200, z + 10))}
              className="p-2 rounded-lg hover:bg-paper-100 transition-colors text-ink-700"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <div className="w-px h-5 bg-hairline mx-1" />
            <button
              onClick={() => setZoom(100)}
              className="p-2 rounded-lg hover:bg-paper-100 transition-colors text-ink-700"
            >
              <Maximize2 className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* PDF 内容 */}
        <div className="flex-1 min-h-0 overflow-auto px-4 pb-4" style={{ scrollbarGutter: 'stable' }}>
          {pdfBlob ? (
            <div className="w-max min-w-full flex justify-center">
              <PDFViewerSelector pdfBlob={pdfBlob} scale={zoom / 100} />
            </div>
          ) : (
            <div className="h-full flex items-center justify-center">
              <div className="text-center">
                {pdfLoading ? (
                  <>
                    <RefreshCw className="w-12 h-12 mx-auto mb-4 text-brand animate-spin" />
                    <p className="text-lg font-medium text-ink-500 mb-2">
                      {pdfProgress || t('share.rendering')}
                    </p>
                  </>
                ) : (
                  <>
                    <div className="w-20 h-20 mx-auto mb-6 rounded-2xl bg-paper-200 flex items-center justify-center">
                      <FileText className="w-10 h-10 text-ink-400" />
                    </div>
                    <p className="text-lg font-medium text-ink-500 mb-2">
                      {pdfProgress || t('share.preparing')}
                    </p>
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
