// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import CreateNew from './index'
import { resetRuntimeFeaturesForTest, setRuntimeFeaturesForTest } from '@/lib/runtimeEnv'

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function LocationProbe() {
  const location = useLocation()
  return <output>{location.pathname}{location.search}{location.hash}</output>
}

describe('CreateNew entry routing', () => {
  let container: HTMLDivElement
  let root: Root

  beforeEach(() => {
    localStorage.clear()
    localStorage.setItem('app-language', 'zh')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
  })

  afterEach(async () => {
    await act(async () => root.unmount())
    container.remove()
    localStorage.clear()
    resetRuntimeFeaturesForTest()
  })

  it('shows conversation creation card and routes to /agent/new when agentEnabled=true', async () => {
    setRuntimeFeaturesForTest({ agent_enabled: true })
    await act(async () => {
      root.render(<MemoryRouter initialEntries={['/create-new']}><CreateNew /><LocationProbe /></MemoryRouter>)
    })
    const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.includes('开始对话'))!
    expect(button).toBeDefined()
    await act(async () => button.click())
    expect(container.querySelector('output')?.textContent).toBe('/agent/new?mode=create')
  })

  it('replaces conversation card with Skill guide card when agentEnabled=false', async () => {
    setRuntimeFeaturesForTest({ agent_enabled: false })
    await act(async () => {
      root.render(<MemoryRouter initialEntries={['/create-new']}><CreateNew /><LocationProbe /></MemoryRouter>)
    })
    expect(container.textContent).not.toContain('从对话开始')
    expect(container.textContent).not.toContain('开始对话')
    const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.includes('查看 Skill 指南'))!
    expect(button).toBeDefined()
    await act(async () => button.click())
    expect(container.querySelector('output')?.textContent).toBe('/#skills-quickstart')
  })

  it.each([true, false])('keeps file import routing with agentEnabled=%s', async (agentEnabled) => {
    setRuntimeFeaturesForTest({ agent_enabled: agentEnabled })
    await act(async () => {
      root.render(<MemoryRouter initialEntries={['/create-new']}><CreateNew /><LocationProbe /></MemoryRouter>)
    })
    const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.includes('导入文件'))!
    expect(button).toBeDefined()
    await act(async () => button.click())
    expect(container.querySelector('output')?.textContent).toBe('/my-resumes?openAIImport=1')
  })
})
