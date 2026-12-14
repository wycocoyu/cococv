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
  return <output>{location.pathname}{location.search}</output>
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

  it.each([true, false])('routes conversation creation with agentEnabled=%s', async (agentEnabled) => {
    setRuntimeFeaturesForTest({ agent_enabled: agentEnabled })
    await act(async () => {
      root.render(<MemoryRouter initialEntries={['/create-new']}><CreateNew /><LocationProbe /></MemoryRouter>)
    })
    const button = Array.from(container.querySelectorAll('button')).find((item) => item.textContent?.includes('开始对话'))!
    expect(button).toBeDefined()
    await act(async () => button.click())
    expect(container.querySelector('output')?.textContent).toBe(
      agentEnabled ? '/agent/new?mode=create' : '/my-resumes?openAIImport=1',
    )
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
