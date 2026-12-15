/**
 * 创建简历入口页面
 * 统一接入 Editorial 设计系统与全站皮肤变量，同时保留 NEO 粗野风变体覆盖
 */
import { motion } from 'framer-motion'
import {
  ArrowLeft,
  Terminal,
  Wand2,
  Upload,
  X,
} from 'lucide-react'
import { useLocation, useNavigate } from 'react-router-dom'
import { setCurrentResumeId } from '@/services/resumeStorage'
import { useLocale } from '@/contexts/LocaleContext'
import { cn } from '@/lib/utils'
import { useRuntimeFeatures } from '@/lib/runtimeEnv'

export default function CreateNew() {
  const navigate = useNavigate()
  const location = useLocation()
  const { t } = useLocale()
  const { agentEnabled } = useRuntimeFeatures()
  const returnPath = location.state?.from === '/my-resumes' ? '/my-resumes' : '/'

  const handleUpload = () => {
    navigate('/my-resumes?openAIImport=1')
  }

  const handleWizard = () => {
    navigate(agentEnabled ? '/agent/new?mode=create' : '/#skills-quickstart')
  }

  const handleBlank = () => {
    setCurrentResumeId(null)
    localStorage.removeItem('resume_v2_data')
    navigate('/workspace/new')
  }

  const handleClose = () => navigate(returnPath)

  return (
    <div className="relative min-h-screen ed-canvas text-ink font-sans overflow-hidden">
      {/* 左上角返回 */}
      <div className="fixed top-6 left-6 z-50">
        <motion.button
          whileHover={{ x: -2 }}
          whileTap={{ scale: 0.97 }}
          onClick={handleClose}
          className={cn(
            'inline-flex items-center gap-2 rounded-lg border border-hairline bg-paper-50 px-4 py-2 text-xs font-semibold text-ink shadow-elev-xs',
            'hover:bg-paper-100 transition-colors',
            'neo:rounded-none neo:border-2 neo:border-black neo:bg-[#F0F0E8] neo:font-mono neo:font-bold neo:uppercase neo:tracking-wide neo:shadow-[2px_2px_0px_0px_#000000]',
          )}
        >
          <ArrowLeft className="w-4 h-4" />
          {t('common.back')}
        </motion.button>
      </div>

      {/* 居中模态对话框 */}
      <div className="relative z-10 min-h-screen flex items-center justify-center p-6">
        <motion.div
          initial={{ opacity: 0, scale: 0.96, y: 8 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
          className={cn(
            'ed-card w-full max-w-3xl overflow-hidden',
            'neo:shadow-[8px_8px_0px_0px_#000000]',
          )}
        >
          {/* 标题区 */}
          <div className="relative px-8 pt-7 pb-6">
            <button
              type="button"
              onClick={handleClose}
              aria-label={t('common.close')}
              className="absolute top-5 right-5 flex h-8 w-8 items-center justify-center rounded-lg border border-hairline text-ink-400 hover:text-ink hover:border-paper-300 transition-colors neo:rounded-none neo:border-black/40"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="ed-eyebrow mb-3">
              {t('create.eyebrow')}
            </div>
            <h1 className="text-3xl md:text-4xl font-serif font-bold text-ink leading-tight mb-2">
              {t('create.title')}
            </h1>
            <p className="text-sm text-ink-500">
              {agentEnabled ? t('create.subtitle') : t('create.subtitleNoAgent')}
            </p>
          </div>

          {/* 两列卡片 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 px-8 pb-8">
            {/* 左卡片：从文件导入 */}
            <motion.div
              whileHover={{ y: -2 }}
              className="group cursor-pointer"
              onClick={handleUpload}
            >
              <div className="ed-card h-full flex flex-col">
                <div className="p-6 pb-2">
                  <div className="w-12 h-12 flex items-center justify-center rounded-xl border border-hairline bg-paper-100 text-ink neo:rounded-none neo:border-2 neo:border-black neo:shadow-[2px_2px_0px_0px_#000000]">
                    <Upload className="w-6 h-6" strokeWidth={1.6} />
                  </div>
                </div>

                <div className="px-6 pb-2">
                  <div className="text-xs font-medium text-ink-400 mb-1 neo:font-mono">{t('create.importTag')}</div>
                  <h2 className="text-2xl font-serif font-bold text-ink leading-tight">
                    {t('create.importTitle')}
                  </h2>
                </div>

                <div className="px-6 pb-5 flex-1">
                  <p className="text-sm text-ink-500 leading-relaxed">
                    {t('create.importDesc')}
                  </p>
                </div>

                <div className="px-6 pb-6">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleUpload()
                    }}
                    className={cn(
                      'w-full flex items-center justify-center gap-2 rounded-lg border border-hairline bg-paper-50 px-4 py-2.5 text-sm font-semibold text-ink hover:bg-paper-100 transition-colors',
                      'neo:rounded-none neo:border-2 neo:border-black neo:font-mono neo:font-bold neo:uppercase neo:tracking-wide neo:shadow-[2px_2px_0px_0px_#000000]',
                    )}
                  >
                    {t('create.importBtn')}
                  </button>
                </div>
              </div>
            </motion.div>

            {/* 右卡片：Agent 开启时为「从对话开始」，关闭时替换为「用 Skill 生成」 */}
            <motion.div
              whileHover={{ y: -2 }}
              className="group cursor-pointer"
              onClick={handleWizard}
            >
              <div className="ed-card h-full flex flex-col">
                <div className="p-6 pb-2">
                  <div className="w-12 h-12 flex items-center justify-center rounded-xl bg-brand text-white neo:rounded-none neo:border-2 neo:border-black neo:shadow-[2px_2px_0px_0px_#000000]">
                    {agentEnabled ? (
                      <Wand2 className="w-6 h-6" strokeWidth={1.6} />
                    ) : (
                      <Terminal className="w-6 h-6" strokeWidth={1.6} />
                    )}
                  </div>
                </div>

                <div className="px-6 pb-2">
                  <div className="text-xs font-medium text-brand mb-1 neo:font-mono">
                    {agentEnabled ? t('create.chatTag') : t('create.skillTag')}
                  </div>
                  <h2 className="text-2xl font-serif font-bold text-ink leading-tight">
                    {agentEnabled ? t('create.chatTitle') : t('create.skillTitle')}
                  </h2>
                </div>

                <div className="px-6 pb-5 flex-1">
                  <p className="text-sm text-ink-500 leading-relaxed">
                    {agentEnabled ? t('create.chatDesc') : t('create.skillDesc')}
                  </p>
                </div>

                <div className="px-6 pb-6">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation()
                      handleWizard()
                    }}
                    className={cn(
                      'w-full flex items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-deep transition-colors',
                      'neo:rounded-none neo:border-2 neo:border-black neo:font-mono neo:font-bold neo:uppercase neo:tracking-wide neo:shadow-[2px_2px_0px_0px_#000000]',
                    )}
                  >
                    {agentEnabled ? t('create.chatBtn') : t('create.skillBtn')}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>

          {/* 底部 Skip */}
          <div className="px-8 pb-6 text-center border-t border-hairline pt-5">
            <button
              type="button"
              onClick={handleBlank}
              className="text-xs text-ink-500 hover:text-ink transition-colors underline-offset-2 hover:underline neo:font-mono"
            >
              {t('create.blankLink')}
            </button>
          </div>
        </motion.div>
      </div>
    </div>
  )
}
