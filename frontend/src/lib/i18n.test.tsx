// @vitest-environment jsdom

import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { LocaleProvider, useLocale } from '@/contexts/LocaleContext'
import {
  IP_LOCALE_CACHE_KEY,
  LOCALE_KEY,
  detectIpLocale,
  getLocale,
  setLocale,
} from '@/lib/i18n'

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function Probe() {
  const { locale, t } = useLocale()
  return (
    <div>
      <span data-testid="locale">{locale}</span>
      <span data-testid="title">{t('landing.title1')}</span>
    </div>
  )
}

describe('IP-based locale detection', () => {
  let container: HTMLDivElement
  let root: Root
  const originalFetch = globalThis.fetch

  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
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
    sessionStorage.clear()
    globalThis.fetch = originalFetch
    vi.restoreAllMocks()
  })

  it('auto-switches LocaleProvider to en when /api/locale reports overseas IP', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ locale: 'en', country: 'OVERSEAS', source: 'ip' }),
    }) as unknown as typeof fetch

    await act(async () => {
      root.render(
        <LocaleProvider>
          <Probe />
        </LocaleProvider>,
      )
    })
    await act(async () => {
      await Promise.resolve()
    })

    expect(container.querySelector('[data-testid="locale"]')?.textContent).toBe('en')
    expect(sessionStorage.getItem(IP_LOCALE_CACHE_KEY)).toBe('en')
    expect(document.documentElement.getAttribute('lang')).toBe('en')
  })

  it('auto-switches LocaleProvider to zh when /api/locale reports China IP even if browser is en-US', async () => {
    Object.defineProperty(navigator, 'languages', { value: ['en-US'], configurable: true })
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ locale: 'zh', country: 'CN_REGION', source: 'ip' }),
    }) as unknown as typeof fetch

    await act(async () => {
      root.render(
        <LocaleProvider>
          <Probe />
        </LocaleProvider>,
      )
    })
    await act(async () => {
      await Promise.resolve()
    })

    expect(container.querySelector('[data-testid="locale"]')?.textContent).toBe('zh')
    expect(sessionStorage.getItem(IP_LOCALE_CACHE_KEY)).toBe('zh')
  })

  it('respects explicit manual localStorage choice and skips /api/locale fetch', async () => {
    setLocale('en')
    const mockFetch = vi.fn()
    globalThis.fetch = mockFetch as unknown as typeof fetch

    const res = await detectIpLocale('http://127.0.0.1:9000')
    expect(res).toBeNull()
    expect(mockFetch).not.toHaveBeenCalled()
    expect(localStorage.getItem(LOCALE_KEY)).toBe('en')
    expect(getLocale()).toBe('en')
  })

  it('falls back silently when /api/locale returns local or network error', async () => {
    Object.defineProperty(navigator, 'languages', { value: ['zh-CN'], configurable: true })
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ locale: null, country: null, source: 'local' }),
    }) as unknown as typeof fetch

    const res = await detectIpLocale('http://127.0.0.1:9000')
    expect(res).toBeNull()
    expect(getLocale()).toBe('zh')
  })
})
