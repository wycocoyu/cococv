// @vitest-environment jsdom

import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: false,
    user: null,
    loading: false,
    logout: vi.fn(),
    openModal: vi.fn(),
  }),
}))

vi.mock('@/pages/WorkspaceLayout', () => ({
  default: ({ children }: { children: ReactNode }) => <div data-testid="workspace-layout">{children}</div>,
}))

vi.mock('@/pages/Builder/templates/ResumeRenderer', () => ({
  default: () => <div data-testid="mock-renderer" />,
}))

import { LocaleProvider } from '@/contexts/LocaleContext'
import { DICTS } from '@/i18n/dict'
import { setLocale } from '@/lib/i18n'
import { SKINS, setStoredSkin } from '@/lib/skin'
import CreateNew from '@/pages/CreateNew'
import Terms from '@/pages/Legal/Terms'
import Privacy from '@/pages/Legal/Privacy'
import Changelog from '@/pages/Changelog'
import TemplatesPage from '@/pages/Templates'
import { SkinPickerModal } from '@/pages/Workspace/v2/components/SkinPickerModal'
import { HeaderActions } from '@/pages/Workspace/v2/components/HeaderActions'
import { PreviewPanel } from '@/pages/Workspace/v2/PreviewPanel'
import ChatEmptyState from '@/components/agent-chat/ChatEmptyState'
import Composer from '@/components/agent-chat/Composer'
import ByokConfigModal from '@/components/agent-chat/ByokConfigModal'
import BasicPanel from '@/pages/Workspace/v2/EditPanel/BasicPanel'
import { SmartOnePage } from '@/pages/Workspace/v2/SidePanel/SmartOnePage'
import { TemplateTab, FormatTab } from '@/pages/Workspace/v2/SidePanel/SettingsDrawer'
import { ResumeDiffCard } from '@/components/agent-chat/ResumeDiffCard'
import ResumeSuggestionsCard from '@/components/agent-chat/ResumeSuggestionsCard'
import DiagnosisToolCards from '@/components/agent-chat/DiagnosisToolCards'

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

describe('Pages i18n, anti-hype copy & skin support', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    localStorage.clear()
    document.documentElement.removeAttribute('data-skin')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => {
      root.unmount()
    })
    container.remove()
    localStorage.clear()
    document.documentElement.removeAttribute('data-skin')
  })

  it('keeps Landing FAQ copy grounded without hype or guarantee claims in zh and en', () => {
    expect(DICTS.zh['faq.q1']).toBe('收费吗？')
    expect(DICTS.zh['faq.a1']).toContain('27 套模板')
    expect(DICTS.zh['faq.a4']).not.toContain('仅供参考')
    expect(DICTS.en['faq.a1']).toContain('27 templates')
    expect(DICTS.en['faq.a4']).toContain('draft')
  })

  it('renders TemplatesPage in English when locale is en', async () => {
    localStorage.setItem('app-language', 'en')
    await act(async () => {
      root.render(
        <LocaleProvider>
          <MemoryRouter>
            <TemplatesPage />
          </MemoryRouter>
        </LocaleProvider>,
      )
    })
    await act(async () => {
      await Promise.resolve()
    })

    expect(container.textContent).toContain('Pick a template and start writing')
    expect(container.textContent).toContain('All templates')
    expect(container.textContent).toContain('Try online')
    expect(container.textContent).toContain('Copy prompt')
  })

  it('renders CreateNew with ed-canvas skin support and zh/en copy without hype', async () => {
    localStorage.setItem('app-language', 'zh')
    await act(async () => {
      root.render(
        <LocaleProvider>
          <MemoryRouter>
            <CreateNew />
          </MemoryRouter>
        </LocaleProvider>,
      )
    })
    expect(container.querySelector('.ed-canvas')).not.toBeNull()
    expect(container.textContent).toContain('从哪里开始')
    expect(container.textContent).not.toContain('永久使用')
    expect(container.textContent).not.toContain('专业简历')

    await act(async () => {
      setLocale('en')
    })
    expect(container.textContent).toContain('Where to start')
    expect(container.textContent).toContain('Import from file')
    expect(container.textContent).toContain('Start with chat')
  })

  it('renders Terms, Privacy, and Changelog in English with ed-canvas', async () => {
    localStorage.setItem('app-language', 'en')
    await act(async () => {
      root.render(
        <LocaleProvider>
          <MemoryRouter>
            <Terms />
          </MemoryRouter>
        </LocaleProvider>,
      )
    })
    expect(container.querySelector('.ed-canvas')).not.toBeNull()
    expect(container.textContent).toContain('Terms of Service')
    expect(container.textContent).toContain('1. About the service')

    await act(async () => {
      root.render(
        <LocaleProvider>
          <MemoryRouter>
            <Privacy />
          </MemoryRouter>
        </LocaleProvider>,
      )
    })
    expect(container.textContent).toContain('Privacy Policy')
    expect(container.textContent).toContain('2. Information we collect')

    await act(async () => {
      root.render(
        <LocaleProvider>
          <MemoryRouter>
            <Changelog />
          </MemoryRouter>
        </LocaleProvider>,
      )
    })
    expect(container.textContent).toContain('Changelog')
    expect(container.textContent).toContain('Added')
  })

  it('renders all 5 skins in SkinPickerModal in English and updates data-skin attribute', async () => {
    localStorage.setItem('app-language', 'en')
    const onPicked = vi.fn()
    await act(async () => {
      root.render(
        <LocaleProvider>
          <SkinPickerModal open={true} onPicked={onPicked} />
        </LocaleProvider>,
      )
    })

    expect(SKINS).toHaveLength(5)
    expect(document.body.textContent).toContain('Interface skin')
    expect(document.body.textContent).toContain('Draft')
    expect(document.body.textContent).toContain('Ink Night')
    expect(document.body.textContent).toContain('Aurora')

    const draftBtn = Array.from(document.body.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Draft'),
    ) as HTMLButtonElement
    await act(async () => {
      draftBtn.click()
    })
    expect(document.documentElement.getAttribute('data-skin')).toBe('draft')
    expect(onPicked).toHaveBeenCalledWith('draft')

    setStoredSkin('ink')
    expect(document.documentElement.getAttribute('data-skin')).toBe('ink')
  })

  it('renders Workspace v2 HeaderActions/PreviewPanel and AgentChat components in English', async () => {
    localStorage.setItem('app-language', 'en')
    await act(async () => {
      root.render(
        <LocaleProvider>
          <div>
            <PreviewPanel
              resumeData={{ templateType: 'latex' } as any}
              pdfBlob={null}
              loading={false}
              progress=""
              onRender={vi.fn()}
              onDownload={vi.fn()}
              toolbarActions={
                <HeaderActions
                  saveStatus="saved"
                  onGlobalAIImport={vi.fn()}
                  onExportJSON={vi.fn()}
                  onImportJSON={vi.fn()}
                  resumeData={{ templateType: 'latex' }}
                  onDownloadPDF={vi.fn()}
                />
              }
            />
            <ChatEmptyState
              onCreateResume={vi.fn()}
              onImportResume={vi.fn()}
              onSelectExisting={vi.fn()}
              composerSlot={
                <Composer
                  input=""
                  isProcessing={false}
                  isUploadingFile={false}
                  isResumePreviewActive={false}
                  pendingAttachments={[]}
                  fileInputRef={{ current: null }}
                  onSubmit={vi.fn()}
                  onInputChange={vi.fn()}
                  onKeyDown={vi.fn()}
                  onFileChange={vi.fn()}
                  onPasteFiles={vi.fn()}
                  onRemoveAttachment={vi.fn()}
                  onClickUpload={vi.fn()}
                  onShowResumeSelector={vi.fn()}
                />
              }
            />
            <ByokConfigModal open={true} onClose={vi.fn()} />
          </div>
        </LocaleProvider>,
      )
    })

    expect(container.textContent).toContain('Render PDF')
    expect(container.textContent).toContain('Saved')
    expect(container.textContent).toContain('Skin')
    expect(container.textContent).toContain('Import')
    expect(container.textContent).toContain('Export')
    expect(container.textContent).toContain('No PDF preview yet')
    expect(container.textContent).toContain('What can I help you with?')
    expect(container.textContent).toContain('Build via chat')
    expect(container.textContent).toContain('Resume')
    expect(document.body.textContent).toContain('Bring Your Own API Key')
  })

  it('renders BasicPanel, SettingsDrawer tabs, SmartOnePage and agent cards in English', async () => {
    localStorage.setItem('app-language', 'en')
    await act(async () => {
      root.render(
        <LocaleProvider>
          <div>
            <BasicPanel basic={{ name: '', title: '', email: '', phone: '', location: '' } as any} onUpdate={vi.fn()} />
            <SmartOnePage globalSettings={{}} updateGlobalSettings={vi.fn()} pdfBlob={null} loading={false} />
            <TemplateTab templateType="latex" globalSettings={{}} onSelectTemplate={vi.fn()} />
            <FormatTab templateType="latex" globalSettings={{}} updateGlobalSettings={vi.fn()} />
            <ResumeDiffCard
              patch={{
                patch_id: 'p1',
                message_id: 'm1',
                paths: ['basic.title'],
                before: { 'basic.title': 'Dev' },
                after: { 'basic.title': 'Backend Engineer' },
                summary: 'Clarify role',
                operation: 'set',
                status: 'pending',
              }}
            />
            <ResumeSuggestionsCard
              suggestions={[
                {
                  suggestion_id: 's1',
                  assessment_id: 'a1',
                  section: 'experience',
                  severity: 'warning',
                  title: 'Add latency metric',
                  original: 'Built API',
                  recommendation: 'Include p99 latency drop',
                  evidence: 'No metrics',
                  requires_facts: [],
                  status: 'proposed',
                },
              ]}
              onApply={vi.fn()}
              onApplyOne={vi.fn()}
            />
            <DiagnosisToolCards
              items={[
                {
                  type: 'resume_diagnosis',
                  status: 'success',
                  tool: 'cv_analyzer_agent',
                  summary: {
                    overall_score: 80,
                    screening_score: 75,
                    content_score: 78,
                    quality_score: 80,
                    interview_score: 82,
                    competitiveness_score: 80,
                    matching_score: 79,
                  },
                  details: {
                    overall_evaluation: 'Strong stack.',
                    strengths: ['Clear ownership'],
                    issues: { must_fix: [], should_fix: [], optional: [] },
                    dimensions: {
                      content: { score: 78, description: 'Solid', action_label: 'View fixes', action_message: 'view' },
                      interview: { score: 82, description: 'Ready', action_label: 'Prep', action_message: 'prep' },
                      matching: { score: 79, description: 'Good', action_label: 'Match', action_message: 'match' },
                    },
                    analysis_steps: [],
                    actions: [],
                    top_actions: [],
                    next_steps: [],
                    suggestions: [],
                  },
                } as any,
              ]}
            />
          </div>
        </LocaleProvider>,
      )
    })

    expect(container.textContent).toContain('Target Role')
    expect(container.textContent).toContain('Photo (optional)')
    expect(container.textContent).toContain('Smart One-Page')
    expect(container.textContent).toContain('Typeset · LaTeX')
    expect(container.textContent).toContain('Page Margin')
    expect(container.textContent).toContain('Before')
    expect(container.textContent).toContain('Apply')
    expect(container.textContent).toContain('Resume Suggestions')
    expect(container.textContent).toContain('Apply this item')
    expect(container.textContent).toContain('Resume Diagnosis Report')
    expect(container.textContent).toContain('Dimension Scores')
  })
})
