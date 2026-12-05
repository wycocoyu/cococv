import { toast } from '@/lib/toast'
/**
 * 基本信息编辑面板
 */
import { useRef, useState, type ChangeEvent } from 'react'
import { motion } from 'framer-motion'
import { Upload, Loader2, X } from 'lucide-react'
import { cn } from '../../../../lib/utils'
import { useAuth } from '@/contexts/AuthContext'
import { uploadUserPhoto, listUserPhotos, type UserPhoto } from '@/services/photoService'
import { readAndCompressPortraitPhoto } from '@/services/storage/localPhotoStore'
import { InlineDatePicker } from '@/components/InlineDatePicker'
import type { BasicInfo, GlobalSettings, FieldLabelMode } from '../types'
import FieldStyleToggle from './FieldStyleToggle'
import { BASIC_INFO_CONTROL_CLASS, BasicInfoField, BasicInfoInput } from './BasicInfoField'
import { getAgeFromBirthDate } from '../utils/birthDateDisplay'
import { resolveFieldMode, fieldTextLabel } from '../utils/fieldDisplayStyle'
import PortalDropdown from '@/components/common/PortalDropdown'
import { useLocale } from '@/contexts/LocaleContext'

/** 工作年限下拉选项：value 即简历上的展示文本；空 value = 不展示该字段 */
const WORK_YEARS_OPTIONS = [
  { value: '', label: '不展示' },
  { value: '应届生', label: '应届生' },
  ...Array.from({ length: 9 }, (_, i) => ({
    value: `${i + 1}年经验`,
    label: `${i + 1}年经验`,
  })),
  { value: '10年以上经验', label: '10年以上经验' },
]

interface BasicPanelProps {
  basic: BasicInfo
  onUpdate: (data: Partial<BasicInfo>) => void
  globalSettings?: GlobalSettings
  updateGlobalSettings?: (settings: Partial<GlobalSettings>) => void
}

/** 照片位置/大小滑块：人话标签 + 实时数值 + 方向提示（与排版抽屉的滑块同款视觉） */
function PhotoSlider({
  label,
  hint,
  min,
  max,
  value,
  format,
  onChange,
}: {
  label: string
  hint?: string
  min: number
  max: number
  value: number
  format: (v: number) => string
  onChange: (v: number) => void
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-baseline justify-between gap-2">
        <label className="text-[10px] font-medium text-slate-500 uppercase fresh:normal-case tracking-wide fresh:tracking-normal">{label}</label>
        <span className="font-mono fresh:font-sans text-[11px] text-slate-500 tabular-nums shrink-0">{format(value)}</span>
      </div>
      {hint && <p className="text-[10px] text-slate-400 leading-snug">{hint}</p>}
      <input
        type="range"
        min={min}
        max={max}
        step={0.1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full h-1 bg-[#E5E5E0] fresh:bg-slate-100 dark:bg-slate-700 rounded-none fresh:rounded-md appearance-none cursor-pointer
                   [&::-webkit-slider-thumb]:appearance-none
                   [&::-webkit-slider-thumb]:w-3
                   [&::-webkit-slider-thumb]:h-3
                   [&::-webkit-slider-thumb]:bg-[#4285F4]
                   [&::-webkit-slider-thumb]:border-none
                   [&::-webkit-slider-thumb]:cursor-pointer
                   [&::-moz-range-thumb]:w-3
                   [&::-moz-range-thumb]:h-3
                   [&::-moz-range-thumb]:bg-[#4285F4]
                   [&::-moz-range-thumb]:border-none
                   [&::-moz-range-thumb]:cursor-pointer"
      />
    </div>
  )
}

const BasicPanel = ({ basic, onUpdate, globalSettings, updateGlobalSettings }: BasicPanelProps) => {
  const { t } = useLocale()
  const workYearsOptions = [
    { value: '', label: t('ws.basic.workYearsHide') },
    { value: '应届生', label: t('ws.basic.workYearsGrad') },
    ...Array.from({ length: 9 }, (_, i) => ({
      value: `${i + 1}年经验`,
      label: t('ws.basic.workYearsN', { n: i + 1 }),
    })),
    { value: '10年以上经验', label: t('ws.basic.workYears10Plus') },
  ]
  const { isAuthenticated, token } = useAuth()
  const useCloudPhoto = isAuthenticated && Boolean(token)
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // 历史照片复用：从 COS 已上传照片里挑一张，避免重复上传
  const [galleryOpen, setGalleryOpen] = useState(false)
  const [galleryLoading, setGalleryLoading] = useState(false)
  const [galleryPhotos, setGalleryPhotos] = useState<UserPhoto[]>([])

  const applyPhoto = (url: string) => {
    onUpdate({
      photo: url,
      photoOffsetX: basic?.photoOffsetX ?? 0,
      photoOffsetY: basic?.photoOffsetY ?? -2,
      photoWidthCm: basic?.photoWidthCm ?? 3,
      photoHeightCm: basic?.photoHeightCm ?? 3,
    })
  }

  const handleToggleGallery = async () => {
    if (!isAuthenticated || !token) {
      return
    }
    const next = !galleryOpen
    setGalleryOpen(next)
    if (next) {
      setGalleryLoading(true)
      try {
        setGalleryPhotos(await listUserPhotos(token))
      } catch (err: any) {
        toast.error(err?.message || '读取照片列表失败')
        setGalleryOpen(false)
      } finally {
        setGalleryLoading(false)
      }
    }
  }

  const handleSelectPhoto = () => {
    fileInputRef.current?.click()
  }

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''

    setUploading(true)
    try {
      if (useCloudPhoto && token) {
        // 前端预校验：与后端 2MB / 图片类型限制一致，避免上传后才失败
        if (!file.type.startsWith('image/')) {
          toast.error('仅支持图片文件')
          return
        }
        if (file.size > 2 * 1024 * 1024) {
          toast.error('图片过大，最大支持 2MB')
          return
        }
        const result = await uploadUserPhoto(file, token)
        applyPhoto(result.url)
        // 若"已上传照片"面板开着，把新照片插到最前，避免列表停留在上传前的旧状态
        setGalleryPhotos((prev) =>
          prev.some((p) => p.url === result.url) ? prev : [{ url: result.url, key: result.key }, ...prev]
        )
      } else {
        const dataUrl = await readAndCompressPortraitPhoto(file)
        applyPhoto(dataUrl)
        toast.success(t('ws.basic.photoSavedLocal'))
      }
    } catch (err: any) {
      toast.error(err?.message || t('ws.basic.uploadFail'))
    } finally {
      setUploading(false)
    }
  }

  const hasPhoto = Boolean(basic?.photo)
  const photoOffsetX = basic?.photoOffsetX ?? 0
  const photoOffsetY = basic?.photoOffsetY ?? -2
  const normalizeDecimal = (value: number, digits = 2) => Number(value.toFixed(digits))
  // 以当前正确渲染位置作为 UI 的 0 点（内部绝对值 +2）
  const photoOffsetYDisplay = normalizeDecimal(photoOffsetY + 2, 2)
  const photoWidthCm = basic?.photoWidthCm ?? 3
  const photoHeightCm = basic?.photoHeightCm ?? 3
  const birthDateDisplayMode = globalSettings?.birthDateDisplayMode || 'birthDate'
  const birthDateValue = basic?.birthDate?.trim() || ''
  const birthAge = getAgeFromBirthDate(birthDateValue)
  const now = new Date()
  const latestBirthMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
  const birthDateIsInvalid = Boolean(birthDateValue && birthAge === null)
  const birthDateNeedsReview = birthAge !== null && birthAge < 14
  const birthDisplayPreview = birthDateDisplayMode === 'age'
    ? (birthAge !== null ? t('ws.basic.ageUnit', { n: birthAge }) : t('ws.basic.notCalculated'))
    : (birthDateValue || t('ws.basic.notFilled'))

  // 每字段「显示样式」切换：mode 落 globalSettings.fieldLabelModes（标签 + 值 / 仅值）
  const setFieldMode = (key: string, mode: FieldLabelMode) =>
    updateGlobalSettings?.({
      fieldLabelModes: { ...globalSettings?.fieldLabelModes, [key]: mode },
    })
  const styleToggle = (key: string) => (
    <FieldStyleToggle
      mode={resolveFieldMode(key, globalSettings)}
      onModeChange={(mode) => setFieldMode(key, mode)}
      allowIcon={key === 'blog'}
      // 提示里给本字段的真实示例（邮箱：xxx / 工作年限：xxx），与渲染前缀同源
      fieldLabel={fieldTextLabel(key, birthDateDisplayMode)}
    />
  )

  return (
    <div className="space-y-6 p-6">
      {/* 资料 */}
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
        className="space-y-4"
        style={{ containerType: 'inline-size' }}
      >
        <div className="basic-info-layout-grid">
          <div className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
            <BasicInfoInput
              label={t('ws.basic.name')}
              name="name"
              autoComplete="name"
              value={basic?.name || ''}
              onValueChange={(value) => onUpdate({ name: value })}
              placeholder={t('ws.basic.namePh')}
            />
            <BasicInfoInput
              label={t('ws.basic.title')}
              name="job-title"
              autoComplete="organization-title"
              value={basic?.title || ''}
              onValueChange={(value) => onUpdate({ title: value })}
              placeholder={t('ws.basic.titlePh')}
              actions={styleToggle('title')}
            />

            <div className="min-w-0 sm:col-span-2">
              <div className="grid min-w-0 grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
                <div className="min-w-0 space-y-2">
                  <div className="flex h-8 items-center">
                    <label
                      htmlFor="basic-info-birth-date"
                      className="font-mono fresh:font-sans text-xs fresh:text-sm font-bold fresh:font-medium text-[#444850] fresh:text-slate-600 dark:text-slate-300"
                    >
                      {t('ws.basic.birthDate')}
                    </label>
                  </div>
                  <InlineDatePicker
                    triggerId="basic-info-birth-date"
                    triggerClassName={BASIC_INFO_CONTROL_CLASS}
                    value={birthDateValue || null}
                    placeholder={t('ws.basic.birthDatePh')}
                    maxValue={latestBirthMonth}
                    defaultYearOffset={-22}
                    initialView="year"
                    onSelect={(value) => onUpdate({ birthDate: value ?? '' })}
                  />
                </div>

                <div className="min-w-0 space-y-2">
                  <div className="flex h-8 items-center justify-between gap-2">
                    <span className="font-mono fresh:font-sans text-xs fresh:text-sm font-bold fresh:font-medium text-[#444850] fresh:text-slate-600 dark:text-slate-300">
                      {t('ws.basic.showInResume')}
                    </span>
                    <div className="shrink-0">{styleToggle('birthDate')}</div>
                  </div>
                  <div
                    className="grid h-11 grid-cols-2 gap-1 rounded-xl border border-hairline bg-paper-100 p-1 neo:rounded-none neo:border-black neo:bg-[#F1F1EC] dark:border-white dark:bg-[#171717]"
                    role="group"
                    aria-label={t('ws.basic.birthModeAria')}
                  >
                    {([
                      ['age', t('ws.basic.age')],
                      ['birthDate', t('ws.basic.birthDate')],
                    ] as const).map(([mode, label]) => {
                      const active = birthDateDisplayMode === mode
                      return (
                        <button
                          key={mode}
                          type="button"
                          aria-pressed={active}
                          disabled={mode === 'age' && birthDateIsInvalid}
                          onClick={() => updateGlobalSettings?.({ birthDateDisplayMode: mode })}
                          className={cn(
                            'min-w-0 rounded-lg px-2 text-xs font-semibold transition-[background-color,color,box-shadow] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-40 neo:rounded-none neo:font-bold neo:focus-visible:ring-blue-500',
                            active
                              ? 'bg-brand text-white neo:bg-[#4285F4] neo:text-white neo:shadow-[1px_1px_0_0_#000] dark:bg-[#4285F4] dark:text-white dark:shadow-[1px_1px_0_0_#fff]'
                              : 'bg-transparent text-ink-500 hover:bg-paper-50 hover:text-ink neo:text-slate-600 neo:hover:bg-white dark:text-slate-300 dark:hover:bg-slate-800'
                          )}
                        >
                          {label}
                        </button>
                      )
                    })}
                  </div>
                </div>

                <div
                  className={cn(
                    'sm:col-span-2 flex min-h-5 items-start gap-1.5 text-xs leading-5',
                    birthDateIsInvalid
                      ? 'text-red-600 dark:text-red-400'
                      : birthDateNeedsReview
                        ? 'text-amber-700 dark:text-amber-400'
                        : 'text-slate-400 dark:text-slate-500'
                  )}
                  role={birthDateIsInvalid ? 'alert' : undefined}
                >
                  {birthDateIsInvalid
                    ? t('ws.basic.birthInvalid')
                    : birthDateNeedsReview
                      ? t('ws.basic.birthConfirmAge', { n: birthAge ?? 0 })
                      : t('ws.basic.birthPreview', { v: birthDisplayPreview })}
                </div>
              </div>
            </div>

            <BasicInfoField label={t('ws.basic.workYears')} actions={styleToggle('workYears')}>
              {(controlId) => (
                <PortalDropdown
                  triggerId={controlId}
                  value={basic?.workYears || ''}
                  options={workYearsOptions}
                  placeholder={t('ws.basic.workYearsPh')}
                  onSelect={(value) => onUpdate({ workYears: value ?? '' })}
                  triggerClassName={BASIC_INFO_CONTROL_CLASS}
                  triggerLabelClassName="text-[15px] font-normal"
                  dropdownClassName="min-w-[12rem]"
                />
              )}
            </BasicInfoField>

            <BasicInfoInput
              label={t('ws.basic.location')}
              name="location"
              autoComplete="address-level2"
              value={basic?.location || ''}
              onValueChange={(value) => onUpdate({ location: value })}
              placeholder={t('ws.basic.locationPh')}
              actions={styleToggle('location')}
            />

            <BasicInfoInput
              label={t('ws.basic.email')}
              name="email"
              type="email"
              inputMode="email"
              autoComplete="email"
              spellCheck={false}
              value={basic?.email || ''}
              onValueChange={(value) => onUpdate({ email: value })}
              placeholder={t('ws.basic.emailPh')}
              actions={styleToggle('email')}
            />
            <BasicInfoInput
              label={t('ws.basic.phone')}
              name="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={basic?.phone || ''}
              onValueChange={(value) => onUpdate({ phone: value })}
              placeholder={t('ws.basic.phonePh')}
              actions={styleToggle('phone')}
            />

            <BasicInfoInput
              label={t('ws.basic.blog')}
              name="website"
              type="url"
              inputMode="url"
              autoComplete="url"
              spellCheck={false}
              value={basic?.blog || ''}
              onValueChange={(value) => onUpdate({ blog: value })}
              placeholder={t('ws.basic.blogPh')}
              actions={styleToggle('blog')}
              fieldClassName="sm:col-span-2"
            />
          </div>

          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, delay: 7 * 0.04, ease: 'easeOut' }}
            className="w-full min-w-0"
          >
            <div className="rounded-xl border border-hairline bg-paper-50 p-4 shadow-elev-xs neo:rounded-none neo:border-2 neo:border-black neo:bg-white neo:shadow-[2px_2px_0px_0px_#000000] dark:shadow-[2px_2px_0px_0px_#ffffff]">
              <div className="flex items-center justify-between mb-3">
                <div className="text-sm font-semibold text-ink neo:text-slate-800 dark:text-slate-100">
                  {t('ws.basic.photoTitle')}
                </div>
                {hasPhoto && (
                  <button
                    type="button"
                    onClick={() => onUpdate({ photo: '' })}
                    className="flex items-center gap-1 text-xs text-rose-500 hover:text-rose-600"
                    title={t('ws.basic.photoRemove')}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={handleSelectPhoto}
                disabled={uploading}
                className={cn(
                  'flex h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed transition-[border-color,color,background-color,opacity]',
                  'border-paper-300 text-ink-400 hover:border-ink-300 hover:bg-paper-100 hover:text-ink-700',
                  'neo:rounded-none neo:border-2 neo:border-black neo:text-slate-400 neo:hover:border-slate-400 neo:hover:bg-slate-50/60 neo:hover:text-slate-600',
                  uploading && 'opacity-60'
                )}
                title={useCloudPhoto ? t('ws.basic.photoUpload') : t('ws.basic.photoUploadLocal')}
              >
                {hasPhoto ? (
                  <img
                    src={basic.photo}
                    alt={t('ws.basic.photoAlt')}
                    className="w-full h-full object-contain rounded-none fresh:rounded-md bg-white"
                  />
                ) : (
                  <>
                    {uploading ? (
                      <Loader2 className="w-6 h-6 animate-spin" />
                    ) : (
                      <Upload className="w-6 h-6" />
                    )}
                    <span className="text-xs font-medium">
                      {useCloudPhoto ? t('ws.basic.photoUpload') : t('ws.basic.photoUploadLocal')}
                    </span>
                  </>
                )}
              </button>

              {/* 从已上传照片里复用（避免重复上传） */}
              {useCloudPhoto && (
                <button
                  type="button"
                  onClick={handleToggleGallery}
                  className="mt-2 w-full rounded-xl border border-hairline bg-paper-50 py-1.5 text-xs font-semibold text-ink-700 transition-colors hover:bg-paper-100 neo:rounded-none neo:border-black neo:bg-white neo:font-mono neo:font-bold neo:text-slate-700 neo:hover:bg-slate-50"
                >
                  {galleryOpen ? t('ws.basic.photoGalleryOpen') : t('ws.basic.photoGalleryChoose')}
                </button>
              )}

              {galleryOpen && (
                <div className="mt-2 rounded-xl border border-hairline p-2 neo:rounded-none neo:border-2 neo:border-black">
                  {galleryLoading ? (
                    <div className="flex items-center justify-center gap-2 py-4 text-xs text-ink-500 neo:text-slate-500">
                      <Loader2 className="w-4 h-4 animate-spin" /> {t('common.loading')}
                    </div>
                  ) : galleryPhotos.length === 0 ? (
                    <div className="py-4 text-center text-xs text-ink-400 neo:text-slate-400">{t('ws.basic.photoGalleryEmpty')}</div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {galleryPhotos.map((p) => {
                        const active = basic?.photo === p.url
                        return (
                          <button
                            key={p.key}
                            type="button"
                            onClick={() => {
                              applyPhoto(p.url)
                              setGalleryOpen(false)
                            }}
                            className={cn(
                              'aspect-square overflow-hidden rounded-lg border bg-paper-50 transition-all neo:rounded-none neo:border-2',
                              active
                                ? 'border-brand shadow-elev-sm neo:border-blue-700 neo:shadow-[2px_2px_0px_0px_#1d4ed8]'
                                : 'border-hairline hover:border-paper-300 neo:border-black'
                            )}
                            title={t('ws.basic.photoUseThis')}
                          >
                            <img src={p.url} alt={t('ws.basic.photoUploadedAlt')} className="w-full h-full object-cover" />
                          </button>
                        )
                      })}
                    </div>
                  )}
                </div>
              )}

              {hasPhoto && (
                <div className="mt-4 space-y-4">
                  <PhotoSlider
                    label={t('ws.basic.photoOffsetX')}
                    hint={t('ws.basic.photoOffsetXHint')}
                    min={-6}
                    max={6}
                    value={photoOffsetX}
                    format={(v) => `${v > 0 ? '+' : ''}${v} cm`}
                    onChange={(v) => onUpdate({ photoOffsetX: v })}
                  />
                  <PhotoSlider
                    label={t('ws.basic.photoOffsetY')}
                    hint={t('ws.basic.photoOffsetYHint')}
                    min={-4}
                    max={8}
                    value={photoOffsetYDisplay}
                    format={(v) => `${v > 0 ? '+' : ''}${v} cm`}
                    onChange={(v) => onUpdate({ photoOffsetY: normalizeDecimal(v - 2, 2) })}
                  />
                  <PhotoSlider
                    label={t('ws.basic.photoWidth')}
                    min={1.2}
                    max={5}
                    value={photoWidthCm}
                    format={(v) => `${v} cm`}
                    onChange={(v) => onUpdate({ photoWidthCm: v })}
                  />
                  <PhotoSlider
                    label={t('ws.basic.photoHeight')}
                    min={1.2}
                    max={6}
                    value={photoHeightCm}
                    format={(v) => `${v} cm`}
                    onChange={(v) => onUpdate({ photoHeightCm: v })}
                  />
                  <p className="text-[10px] text-slate-400">
                    {t('ws.basic.photoLatexHint')}
                  </p>
                </div>
              )}

              {!useCloudPhoto && (
                <div className="mt-3 text-xs text-slate-400">
                  {t('ws.basic.photoLocalHint')}
                </div>
              )}
            </div>
          </motion.div>
        </div>
      </motion.div>
    </div>
  )
}

export default BasicPanel
