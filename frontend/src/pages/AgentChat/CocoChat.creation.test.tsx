// @vitest-environment jsdom

import { act, StrictMode, type ComponentProps, type PropsWithChildren } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CocoChat from './CocoChat'
import { ResumeProvider, useResumeContext } from '@/contexts/ResumeContext'
import { createConversationRunState } from '@/agent-presentation/ConversationRunReducer'
import { useCLTP, type UseCLTPOptions, type UseCLTPResult } from '@/hooks/useCLTP'
import { resetRuntimeFeaturesForTest, setRuntimeFeaturesForTest } from '@/lib/runtimeEnv'
import { renderPDFStream } from '@/services/api'
import { saveResume, setCurrentResumeId } from '@/services/resumeStorage'
import {
  AGENT_SESSIONS_STORAGE_KEY,
  getLocalAgentSession,
  listLocalAgentSessions,
  saveLocalAgentSession,
} from '@/services/agentLocalHistory'
import type MessageTimeline from '@/components/agent-chat/MessageTimeline'
import type ChatEmptyState from '@/components/agent-chat/ChatEmptyState'
import type ResumeSelector from '@/components/chat/ResumeSelector'
import type AgentPdfPreviewPanel from '@/components/agent-chat/AgentPdfPreviewPanel'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({ user: null, isAuthenticated: false }),
}))
vi.mock('@/contexts/EnvironmentContext', () => ({
  useEnvironment: () => ({ apiBaseUrl: 'http://localhost:9000' }),
}))
vi.mock('@/contexts/LocaleContext', () => {
  const locale = { t: (key: string) => key }
  return { useLocale: () => locale }
})
vi.mock('@/hooks/useCLTP', () => ({ useCLTP: vi.fn() }))
vi.mock('@/services/api', () => ({ renderPDFStream: vi.fn() }))
// Avoid the logo modules' import-time network preloads.
vi.mock('@/pages/Workspace/v2/constants/companyLogos', () => ({
  getLogoUrl: () => null,
  matchCompanyLogo: () => null,
  fetchLogos: vi.fn().mockResolvedValue([]),
  onLogosLoaded: vi.fn(() => () => {}),
}))
vi.mock('@/pages/Workspace/v2/constants/schoolLogos', () => ({
  getSchoolLogoUrl: () => null,
  fetchSchoolLogos: vi.fn().mockResolvedValue([]),
}))
vi.mock('@/services/resumeStorage', () => ({
  saveResume: vi.fn(),
  setCurrentResumeId: vi.fn(),
  getResume: vi.fn().mockResolvedValue(null),
  getAllResumes: vi.fn().mockResolvedValue([]),
  syncLocalResumesToCurrentAccount: vi.fn().mockResolvedValue(undefined),
}))
vi.mock('@/pages/WorkspaceLayout', () => ({
  default: ({ children }: PropsWithChildren) => <>{children}</>,
}))
vi.mock('@/components/common/CustomScrollbar', () => ({
  default: ({ children }: PropsWithChildren) => <main>{children}</main>,
}))
vi.mock('@/components/agent-chat/ChatEmptyState', () => ({
  default: ({ composerSlot, onSelectExisting }: ComponentProps<typeof ChatEmptyState>) => (
    <section data-testid="empty-state">
      {composerSlot}
      <button onClick={onSelectExisting}>Choose resume</button>
    </section>
  ),
}))
vi.mock('@/components/chat/ResumeSelector', () => ({
  default: ({ onCreateResume }: ComponentProps<typeof ResumeSelector>) => (
    <button onClick={onCreateResume}>Create resume</button>
  ),
}))
let timelineProps: ComponentProps<typeof MessageTimeline>
let previewProps: ComponentProps<typeof AgentPdfPreviewPanel>
let resumeContext: ReturnType<typeof useResumeContext>
function ResumeProbe() {
  resumeContext = useResumeContext()
  return null
}
vi.mock('@/components/agent-chat/MessageTimeline', () => ({
  default: (props: ComponentProps<typeof MessageTimeline>) => {
    timelineProps = props
    const { messages, loadedResumes } = props
    return <>
      <ol data-testid="messages">
        {messages.map((message) => (
          <li key={message.id} data-role={message.role}>{message.content}</li>
        ))}
      </ol>
      <output data-testid="loaded-resumes">{JSON.stringify(loadedResumes)}</output>
    </>
  },
}))
vi.mock('@/components/agent-chat/AgentPdfPreviewPanel', () => ({
  default: (props: ComponentProps<typeof AgentPdfPreviewPanel>) => {
    previewProps = props
    return <>
      <aside data-testid="preview">{props.resumeName}</aside>
      <button onClick={props.onRerender}>重新渲染</button>
    </>
  },
}))
vi.mock('@/components/chat/SearchResultPanel', () => ({ default: () => null }))
vi.mock('@/pages/Workspace/v2/shared/AIImportModal', () => ({ default: () => null }))
vi.mock('@/components/agent-chat/ByokConfigModal', () => ({ default: () => null }))

function CreateModeLink() {
  const navigate = useNavigate()
  return <button onClick={() => navigate('/agent/new?mode=create')}>Enter create mode</button>
}

describe('CocoChat conversation creation', () => {
  let container: HTMLDivElement
  let root: Root
  let cltpOptions: UseCLTPOptions
  let stream: UseCLTPResult
  let storageWrites: ReturnType<typeof vi.spyOn<Storage, 'setItem'>>
  const historyMessages = [
    { role: 'user' as const, content: '我想整理之前的工作经历' },
    { role: 'assistant' as const, content: '请告诉我最近负责的项目' },
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    vi.useFakeTimers()
    HTMLElement.prototype.scrollIntoView = vi.fn()
    localStorage.clear()
    window.history.replaceState(null, '', '/agent/new')
    setRuntimeFeaturesForTest({ agent_enabled: true })
    storageWrites = vi.spyOn(Storage.prototype, 'setItem')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Unexpected network request')))
    stream = {
      currentRunState: createConversationRunState('creation-test:idle'),
      isProcessing: false,
      isConnected: false,
      lastError: null,
      lastErrorCode: null,
      answerCompleteCount: 0,
      sendMessage: vi.fn().mockResolvedValue(undefined),
      finalizeStream: vi.fn(),
      cancelStream: vi.fn(),
      disconnect: vi.fn(),
    }
    vi.mocked(useCLTP).mockImplementation((options = {}) => {
      cltpOptions = options
      return stream
    })
    vi.mocked(saveResume).mockImplementation(async (data, id) => ({
      id: id!, name: 'basic' in data ? data.basic.name : data.name, data, createdAt: 1, updatedAt: 2,
    }))
    vi.mocked(renderPDFStream).mockResolvedValue(new Blob(['pdf'], { type: 'application/pdf' }))
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    localStorage.clear()
    resetRuntimeFeaturesForTest()
    expect(fetch).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
    vi.useRealTimers()
    delete (HTMLElement.prototype as Partial<HTMLElement>).scrollIntoView
  })

  async function render(path = '/agent/new') {
    window.history.replaceState(null, '', path)
    await act(async () => {
      root.render(
        <StrictMode>
          <MemoryRouter initialEntries={[path]}>
            <ResumeProvider><CocoChat /><CreateModeLink /><ResumeProbe /></ResumeProvider>
          </MemoryRouter>
        </StrictMode>,
      )
    })
  }

  const messageNodes = () => Array.from(container.querySelectorAll('[data-testid="messages"] li'))
  const historyWrites = () => storageWrites.mock.calls.filter(([key]) => key === AGENT_SESSIONS_STORAGE_KEY)
  const loadedResumes = () => JSON.parse(container.querySelector('[data-testid="loaded-resumes"]')!.textContent!)

  async function click(text: string) {
    const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent === text)
    expect(button).toBeDefined()
    await act(async () => button!.click())
  }

  it.each([
    { type: 'collect_facts', index: 2 },
    { type: 'apply_all' },
  ] as const)('submits gap answers after card action $type', async (action) => {
    await render('/agent/new?mode=create')
    await act(async () => timelineProps.onSuggestionClick?.('补充建议中的信息', action))
    expect(stream.sendMessage).toHaveBeenLastCalledWith('补充建议中的信息', null, action)

    await act(async () => timelineProps.askQuestionHandler!.onSubmit([
      { question: '成果指标是多少？', header: '成果', choice: 'fill', value: '提升20%' },
    ]))
    expect(stream.sendMessage).toHaveBeenLastCalledWith(
      '我确认这些信息：成果 提升20%', null, { type: 'submit_facts' },
    )
  })

  it('opens standalone workspace artifacts and forwards structured actions', async () => {
    const first = { type: 'resume_suggestions', payload: { assessment_id: 'first', suggestions: [] } }
    stream.currentRunState = {
      ...stream.currentRunState,
      artifacts: [{ artifactId: 'suggestions-first', kind: 'resume_suggestions', payload: first }],
    }
    await render('/agent/new?mode=create')
    expect(container.querySelector('[data-testid="preview"]')).not.toBeNull()
    expect(loadedResumes()).toEqual([])
    expect(timelineProps.preferWorkspaceArtifacts).toBe(true)
    expect(previewProps.artifacts).toEqual([{ id: 'suggestions-first', kind: 'suggestions', title: '修改建议', payload: first }])

    await act(async () => previewProps.onClose())
    expect(previewProps.concealed).toBe(true)
    await act(async () => timelineProps.onOpenArtifact?.('suggestions'))
    expect(previewProps).toMatchObject({ concealed: false, activeArtifactId: 'suggestions-first' })

    const latest = { ...first, payload: { assessment_id: 'latest', suggestions: [] } }
    stream.currentRunState = {
      ...stream.currentRunState,
      artifacts: [...stream.currentRunState.artifacts, { artifactId: 'suggestions-latest', kind: 'resume_suggestions', payload: latest }],
    }
    await render('/agent/new?mode=create')
    expect(previewProps.artifacts?.map((item) => item.payload)).toEqual([first, latest])
    await act(async () => timelineProps.onOpenArtifact?.('suggestions', 'suggestions-latest'))
    expect(previewProps.activeArtifactId).toBe('suggestions-latest')
    await act(async () => timelineProps.onOpenArtifact?.('suggestions', 'suggestions-first'))
    expect(previewProps.activeArtifactId).toBe('suggestions-first')
    const action = { type: 'apply_suggestion', index: 2 } as const
    await act(async () => previewProps.onArtifactAction?.('按建议第2条修改', action))
    expect(stream.sendMessage).toHaveBeenLastCalledWith('按建议第2条修改', null, action)
  })

  it('keeps ordinary answers unstructured after an unrelated turn', async () => {
    await render('/agent/new?mode=create')
    await act(async () => timelineProps.onSuggestionClick?.('补充建议中的信息', { type: 'collect_facts', index: 2 }))
    await act(async () => timelineProps.onSuggestionClick?.('我们聊聊面试准备'))
    await act(async () => timelineProps.askQuestionHandler!.onSubmit([
      { question: '目标岗位？', header: '岗位', choice: 'fill', value: '后端开发' },
    ]))
    expect(stream.sendMessage).toHaveBeenLastCalledWith(
      '我确认这些信息：岗位 后端开发', null, undefined,
    )
  })

  it('keeps ordinary entry blank without replacing existing local history', async () => {
    const saved = saveLocalAgentSession('history-1', historyMessages)
    storageWrites.mockClear()
    await render()
    expect(container.querySelector('[data-testid="empty-state"]')).not.toBeNull()
    expect(messageNodes()).toHaveLength(0)
    expect(historyWrites()).toHaveLength(0)
    expect(getLocalAgentSession('history-1')).toEqual(saved)
    expect(listLocalAgentSessions()).toHaveLength(1)
  })

  it('requests creation once without a canned assistant turn through StrictMode and rerender', async () => {
    await render('/agent/new?mode=create')
    expect(container.querySelector('[data-testid="empty-state"]')).toBeNull()
    expect(messageNodes()).toHaveLength(1)
    expect(messageNodes()[0].getAttribute('data-role')).toBe('user')
    expect(stream.sendMessage).toHaveBeenCalledTimes(1)
    expect(stream.sendMessage).toHaveBeenCalledWith('我想从零做一份简历', null, undefined)
    const sessions = listLocalAgentSessions()
    expect(sessions).toHaveLength(1)
    expect(getLocalAgentSession(sessions[0].session_id)?.messages).toEqual([
      { role: 'user', content: '我想从零做一份简历' },
    ])
    expect(historyWrites()).toHaveLength(1)

    await render('/agent/new?mode=create')
    expect(messageNodes().map((node) => node.textContent)).toEqual(['我想从零做一份简历'])
    expect(stream.sendMessage).toHaveBeenCalledTimes(1)
    expect(listLocalAgentSessions()).toEqual(sessions)
    expect(historyWrites()).toHaveLength(1)
  })

  it.each(['/agent/new', '/agent/new?mode=create'])(
    'sends a typed creation request with its target role to the agent from %s',
    async (path) => {
      await render(path)
      const initialMessages = messageNodes().map((node) => node.textContent)
      const message = '我想从零做一份简历，目标岗位是后端开发'
      const textarea = container.querySelector('textarea')!
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, message)
        textarea.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await act(async () => {
        container.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
      })
      expect(stream.sendMessage).toHaveBeenCalledWith(message, null, undefined)
      expect(messageNodes().map((node) => node.textContent)).toEqual([...initialMessages, message])
      expect(messageNodes().at(-1)?.getAttribute('data-role')).toBe('user')
    },
  )

  it('sends creation suggestions to the agent without appending another canned welcome', async () => {
    await render('/agent/new?mode=create')
    const welcome = messageNodes()[0].textContent
    const message = '我想从零做一份简历，目标岗位是后端开发'
    await act(async () => timelineProps.onSuggestionClick?.(message))
    expect(stream.sendMessage).toHaveBeenCalledWith(message, null, undefined)
    expect(messageNodes().map((node) => node.textContent)).toEqual([welcome, message])
  })

  it('sends selector creation to the agent when a conversation already exists', async () => {
    saveLocalAgentSession('history-1', historyMessages)
    await render('/agent/new?sessionId=history-1')
    await act(async () => timelineProps.onOpenResumeSelector?.())
    await click('Create resume')
    expect(stream.sendMessage).toHaveBeenCalledWith('我想从零做一份简历', null, undefined)
    expect(messageNodes().map((node) => node.textContent)).toEqual([
      ...historyMessages.map((message) => message.content), '我想从零做一份简历',
    ])
  })

  it.each(['', '&mode=create'])('preserves explicitly selected history%s', async (mode) => {
    const saved = saveLocalAgentSession('history-1', historyMessages)
    storageWrites.mockClear()
    await render(`/agent/new?sessionId=history-1${mode}`)
    await render(`/agent/new?sessionId=history-1${mode}`)
    expect(messageNodes().map((node) => node.textContent)).toEqual(historyMessages.map((message) => message.content))
    expect(container.querySelector('[data-testid="empty-state"]')).toBeNull()
    expect(getLocalAgentSession('history-1')).toEqual(saved)
    expect(listLocalAgentSessions()).toHaveLength(1)
    expect(historyWrites()).toHaveLength(0)
  })

  it('creates once from the selector and does not append a welcome to existing messages', async () => {
    await render()
    await click('Choose resume')
    await click('Create resume')
    expect(messageNodes()).toHaveLength(1)
    expect(historyWrites()).toHaveLength(1)
    const welcome = messageNodes()[0].textContent
    await click('Enter create mode')
    expect(messageNodes().map((node) => node.textContent)).toEqual([welcome])
    expect(listLocalAgentSessions()[0].message_count).toBe(1)
    expect(historyWrites()).toHaveLength(1)
  })

  async function emitPreviewDraft(title = '后端工程师') {
    await act(async () => {
      cltpOptions.onSSEEvent!({
        id: `draft-${Date.now()}`, type: 'resume_generated', timestamp: new Date().toISOString(),
        data: { resume: { basic: { name: '测试候选人', title } }, summary: '草稿已更新' },
      })
    })
  }

  it('syncs backend patches immediately, preserves exact artifacts and undoes without ghost turns', async () => {
    await render('/agent/new?mode=create')
    await emitPreviewDraft()
    const before = structuredClone(loadedResumes()[0].resumeData)
    const messagesBefore = messageNodes().map((node) => node.textContent)
    vi.mocked(stream.sendMessage).mockClear()
    vi.mocked(saveResume).mockClear()
    await act(async () => {
      cltpOptions.onSSEEvent!({
        id: 'patch-title', type: 'resume_patch', timestamp: new Date().toISOString(),
        data: { patch_id: 'patch-title', paths: ['basic.title'], before: { _raw: '后端工程师' }, after: { _raw: '高级后端工程师' }, operation: 'update', summary: '修改职位' },
      })
    })
    expect(resumeContext.pendingPatches[0].status).toBe('applied')
    expect(resumeContext.canUndoPatch('patch-title')).toBe(true)
    expect(loadedResumes()[0].resumeData.basic.title).toBe('高级后端工程师')
    expect(cltpOptions.resumeData?.basic.title).toBe('高级后端工程师')
    expect(previewProps.resumeData?.basic.title).toBe('高级后端工程师')
    expect(previewProps.artifacts?.map((item) => item.kind)).toEqual(['resume', 'diff'])
    await act(async () => timelineProps.onOpenArtifact?.('diff', 'patch:patch-title'))
    expect(previewProps.activeArtifactId).toBe('patch:patch-title')
    expect(saveResume).not.toHaveBeenCalled()
    await act(async () => resumeContext.undoPatch('patch-title'))
    expect(loadedResumes()[0].resumeData).toEqual(before)
    expect(previewProps.resumeData).toEqual(before)
    expect(resumeContext.pendingPatches[0].status).toBe('undone')
    expect(saveResume).toHaveBeenCalledTimes(1)
    await act(async () => {
      cltpOptions.onSSEEvent!({ id: 'legacy-continue', type: 'auto_continue', timestamp: new Date().toISOString(), data: { next_user_input: 'hidden follow-up' } })
      await vi.advanceTimersByTimeAsync(2000)
    })
    expect(messageNodes().map((node) => node.textContent)).toEqual(messagesBefore)
    expect(stream.sendMessage).not.toHaveBeenCalled()
    expect(container.textContent).not.toContain('[系统内部提示')
  })

  it('quotes report selections into the existing composer draft and focuses it without sending', async () => {
    await render('/agent/new?mode=create')
    await emitPreviewDraft()
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: false })))
    vi.mocked(stream.sendMessage).mockClear()
    const textarea = container.querySelector('textarea')!
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(textarea, '保留草稿')
      textarea.dispatchEvent(new Event('input', { bubbles: true }))
      textarea.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await act(async () => {
      previewProps.onQuoteToChat!('第一行\n\n第二行')
      await vi.advanceTimersByTimeAsync(20)
    })
    expect(textarea.value).toBe('保留草稿\n\n> 第一行\n> 第二行\n\n')
    expect(document.activeElement).toBe(textarea)
    expect(textarea.selectionStart).toBe(textarea.value.length)
    expect(stream.sendMessage).not.toHaveBeenCalled()
  })

  it('groups live patch source IDs into one review and keeps older turns separate', async () => {
    await render('/agent/new?mode=create')
    await emitPreviewDraft()
    const patches = [1, 2].map((index) => ({
      patch_id: `turn-p${index}`, message_id: 'current', paths: ['basic.title'],
      before: { _raw: '旧职位' }, after: { _raw: `新职位${index}` }, summary: `修改${index}`, status: 'applied',
    }))
    await act(async () => patches.forEach((patch) => cltpOptions.onSSEEvent!({
      id: patch.patch_id, type: 'resume_patch', timestamp: '', data: patch,
    })))
    stream.currentRunState = {
      ...stream.currentRunState,
      artifacts: patches.map((patch) => ({ artifactId: `source-${patch.patch_id}`, kind: 'resume_patch', payload: patch })),
    }
    await render('/agent/new?mode=create')
    const review = previewProps.artifacts!.filter((item) => item.kind === 'diff')
    expect(review).toHaveLength(1)
    expect(review[0].payload).toMatchObject(patches.map((patch) => ({ patch_id: patch.patch_id })))
    await act(async () => timelineProps.onOpenArtifact?.('diff', 'source-turn-p2'))
    expect(previewProps.activeArtifactId).toBe('source-turn-p1')
    await act(async () => previewProps.onSelectArtifact!('resume-live'))
    expect(previewProps.activeArtifactId).toBe('resume-live')
    await act(async () => {
      resumeContext.rebindCurrentPatches('historical-turn')
      resumeContext.receiveAppliedPatch({ ...patches[0], patch_id: 'next-turn', message_id: 'current' })
    })
    expect(previewProps.artifacts!.filter((item) => item.kind === 'diff')).toHaveLength(2)
    await act(async () => timelineProps.onOpenArtifact?.('diff', 'patch:next-turn'))
    expect(previewProps.activeArtifactId).toBe('patch:next-turn')
  })

  it('does not swallow show_resume during a creation request', async () => {
    await render('/agent/new?mode=create')
    stream.isProcessing = true
    await render('/agent/new?mode=create')
    await act(async () => {
      cltpOptions.onSSEEvent!({ id: 'show', type: 'tool_result', timestamp: new Date().toISOString(), data: { tool: 'show_resume', structured_data: { type: 'resume_selector' } } })
      cltpOptions.onSSEEvent!({ id: 'done', type: 'done', timestamp: new Date().toISOString(), data: {} })
      await vi.advanceTimersByTimeAsync(50)
    })
    stream.isProcessing = false
    await render('/agent/new?mode=create')
    await act(async () => vi.advanceTimersByTimeAsync(300))
    expect(Array.from(container.querySelectorAll('button')).some((button) => button.textContent === 'Create resume')).toBe(true)
  })

  it('attempts a failed PDF once per version and retries only on request or content changes', async () => {
    vi.mocked(renderPDFStream).mockImplementation(() => new Promise((_, reject) => {
      setTimeout(() => reject(new Error('429 Too Many Requests')), 12)
    }))
    await render('/agent/new?mode=create')
    await emitPreviewDraft()
    await act(async () => vi.advanceTimersByTimeAsync(120))
    expect(renderPDFStream).toHaveBeenCalledTimes(1)
    expect(previewProps).toMatchObject({ loading: false, error: '429 Too Many Requests' })

    await render('/agent/new?mode=create')
    await emitPreviewDraft()
    await act(async () => vi.advanceTimersByTimeAsync(120))
    expect(renderPDFStream).toHaveBeenCalledTimes(1)

    await act(async () => cltpOptions.onSSEEvent!({
      id: 'unchanged-update', type: 'resume_updated', timestamp: new Date().toISOString(),
      data: { resume_data: loadedResumes()[0].resumeData },
    }))
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(renderPDFStream).toHaveBeenCalledTimes(1)
    expect(previewProps.error).toBe('429 Too Many Requests')

    await click('重新渲染')
    expect(previewProps).toMatchObject({ loading: true, error: null })
    await act(async () => vi.advanceTimersByTimeAsync(120))
    expect(renderPDFStream).toHaveBeenCalledTimes(2)
    expect(vi.mocked(renderPDFStream).mock.calls[1][5]?.trigger).toBe('manual-retry')

    await emitPreviewDraft('高级后端工程师')
    await act(async () => vi.advanceTimersByTimeAsync(120))
    expect(renderPDFStream).toHaveBeenCalledTimes(3)
    expect(previewProps).toMatchObject({ loading: false, error: '429 Too Many Requests' })
  })

  it('refreshes a successful preview once when content changes but not for identical data', async () => {
    await render('/agent/new?mode=create')
    await emitPreviewDraft()
    expect(renderPDFStream).toHaveBeenCalledTimes(1)
    await act(async () => vi.advanceTimersByTimeAsync(120))
    await emitPreviewDraft()
    expect(renderPDFStream).toHaveBeenCalledTimes(1)
    await emitPreviewDraft('高级后端工程师')
    expect(renderPDFStream).toHaveBeenCalledTimes(2)
    expect(previewProps).toMatchObject({ loading: false, error: null, pdfBlob: expect.any(Blob) })
  })

  it('renders edits made during a request and ignores the superseded failure', async () => {
    let rejectFirst!: (error: Error) => void
    vi.mocked(renderPDFStream).mockImplementationOnce(() => new Promise((_, reject) => {
      rejectFirst = reject
    }))
    await render('/agent/new?mode=create')
    await emitPreviewDraft()
    const firstSignal = vi.mocked(renderPDFStream).mock.calls[0][5]?.signal
    expect(previewProps.loading).toBe(true)
    await emitPreviewDraft('高级后端工程师')
    expect(renderPDFStream).toHaveBeenCalledTimes(2)
    expect(firstSignal?.aborted).toBe(true)
    const latestBlob = previewProps.pdfBlob
    expect(latestBlob).toBeInstanceOf(Blob)
    await act(async () => rejectFirst(new Error('Old request failed')))
    expect(previewProps).toMatchObject({ pdfBlob: latestBlob, loading: false, error: null })
    await emitPreviewDraft('高级后端工程师')
    expect(renderPDFStream).toHaveBeenCalledTimes(2)
  })

  it('creates the first draft ID and reuses it with updated data on later resume_generated events', async () => {
    await render('/agent/new?mode=create')
    expect(saveResume).not.toHaveBeenCalled()
    expect(loadedResumes()).toEqual([])
    expect(container.querySelector('[data-testid="preview"]')).toBeNull()

    const details = '<ul class="custom-list"><li><p>负责<strong>接口开发</strong></p></li></ul>'
    const sections = {
      workExperience: [{ id: 'work-1', company: '示例公司', position: '工程师', date: '2021-2026', details }],
      experience: [{ id: 'intern-1', company: '实习公司', details }],
      projects: [{ id: 'project-1', name: '接口项目', description: details }],
      openSource: [{ id: 'oss-1', name: '开源项目', description: details }],
      skillContent: details,
      selfEvaluation: '<p>擅长团队协作</p>',
    }
    const emitDraft = async (summary: string) => {
      expect(cltpOptions.onSSEEvent).toBeTypeOf('function')
      await act(async () => {
        cltpOptions.onSSEEvent!({
          id: summary, type: 'resume_generated', timestamp: new Date().toISOString(),
          data: { resume: { basic: { name: '测试候选人', title: summary }, ...sections }, summary: '草稿已更新' },
        })
      })
    }
    await emitDraft('后端工程师初稿')
    expect(saveResume).toHaveBeenCalledTimes(1)
    const [firstData, id] = vi.mocked(saveResume).mock.calls[0]
    expect(id).toMatch(/^resume_latex_/)
    expect(firstData).toMatchObject({ id, basic: { name: '测试候选人', title: '后端工程师初稿' }, ...sections })
    expect(setCurrentResumeId).toHaveBeenLastCalledWith(id)
    expect(loadedResumes()).toHaveLength(1)
    expect(loadedResumes()[0]).toMatchObject({ id, resumeData: { basic: { title: '后端工程师初稿' } } })
    expect(container.querySelector('[data-testid="preview"]')?.textContent).toBe('测试候选人')

    await render('/agent/new?mode=create')
    expect(saveResume).toHaveBeenCalledTimes(1)
    await emitDraft('补充项目后的后端工程师简历')
    expect(saveResume).toHaveBeenCalledTimes(2)
    expect(vi.mocked(saveResume).mock.calls[1]).toEqual([
      expect.objectContaining({ id, basic: expect.objectContaining({ title: '补充项目后的后端工程师简历' }) }),
      id,
    ])
    expect(setCurrentResumeId).toHaveBeenCalledTimes(2)
    expect(setCurrentResumeId).toHaveBeenLastCalledWith(id)
    expect(loadedResumes()).toHaveLength(1)
    expect(loadedResumes()[0]).toMatchObject({ id, resumeData: { basic: { title: '补充项目后的后端工程师简历' } } })
    expect(cltpOptions.resumeData).toMatchObject({ resume_id: id, basic: { title: '补充项目后的后端工程师简历' } })
  })

  it('aliases a generated resume artifact onto the live resume instead of adding a ghost 产物 2', async () => {
    await render('/agent/new?mode=create')
    await emitPreviewDraft()
    stream.currentRunState = {
      ...stream.currentRunState,
      artifacts: [{
        artifactId: 'generated-1', kind: 'resume_generated',
        payload: { resume: { basic: { name: '测试候选人', title: '后端工程师' } }, summary: '草稿已更新' },
      }],
    }
    await render('/agent/new?mode=create')

    const resumeArtifacts = previewProps.artifacts!.filter((item) => item.kind === 'resume')
    expect(resumeArtifacts).toHaveLength(1)
    expect(resumeArtifacts[0].id).toBe('resume-live')
    await act(async () => timelineProps.onOpenArtifact?.('resume', 'generated-1'))
    expect(previewProps.activeArtifactId).toBe('resume-live')
  })
})
