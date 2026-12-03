// @vitest-environment jsdom

import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RecentSessions } from './RecentSessions';
import { saveLocalAgentSession } from '@/services/agentLocalHistory';

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let mockIsAuthenticated = false;
let mockAuthLoading = false;
let mockAgentEnabled = true;

vi.mock('@/contexts/AuthContext', () => ({
  useAuth: () => ({
    isAuthenticated: mockIsAuthenticated,
    loading: mockAuthLoading,
  }),
}));

vi.mock('@/contexts/EnvironmentContext', () => ({
  useEnvironment: () => ({
    apiBaseUrl: 'http://localhost:9000',
  }),
}));

vi.mock('@/lib/runtimeEnv', async () => {
  const actual = await vi.importActual<typeof import('@/lib/runtimeEnv')>('@/lib/runtimeEnv');
  return {
    ...actual,
    useRuntimeFeatures: () => ({
      agentEnabled: mockAgentEnabled,
      authEnabled: false,
      editorAiEnabled: true,
    }),
  };
});

describe('RecentSessions (Issue #83 Part 1 — zero anonymous 401 polling)', () => {
  let container: HTMLDivElement;
  let root: Root;
  let fetchSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    mockIsAuthenticated = false;
    mockAuthLoading = false;
    mockAgentEnabled = true;

    fetchSpy = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          sessions: [],
          pagination: { total: 0, page: 1, page_size: 20, total_pages: 1 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    vi.stubGlobal('fetch', fetchSpy);

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    localStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('fires zero network requests on unauthenticated mount and reads local sessions instead', async () => {
    saveLocalAgentSession('conv-anon-1', [
      { role: 'user', content: '帮我诊断简历' },
      { role: 'assistant', content: '好的，请稍候' },
    ]);

    await act(async () => {
      root.render(
        <RecentSessions
          currentSessionId={null}
          onSelectSession={vi.fn()}
          onCreateSession={vi.fn()}
          onDeleteSession={vi.fn()}
          onRenameSession={vi.fn()}
        />,
      );
    });

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(container.textContent).toContain('帮我诊断简历');
  });

  it('fires zero network requests while auth state is loading', async () => {
    mockIsAuthenticated = false;
    mockAuthLoading = true;

    await act(async () => {
      root.render(
        <RecentSessions
          currentSessionId={null}
          onSelectSession={vi.fn()}
          onCreateSession={vi.fn()}
          onDeleteSession={vi.fn()}
          onRenameSession={vi.fn()}
        />,
      );
    });

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('fetches /api/agent/history/sessions/list only when authenticated', async () => {
    mockIsAuthenticated = true;
    mockAuthLoading = false;

    await act(async () => {
      root.render(
        <RecentSessions
          currentSessionId={null}
          onSelectSession={vi.fn()}
          onCreateSession={vi.fn()}
          onDeleteSession={vi.fn()}
          onRenameSession={vi.fn()}
        />,
      );
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      expect.stringContaining('/api/agent/history/sessions/list?page=1&page_size=20'),
      expect.objectContaining({ credentials: 'include' }),
    );
  });
});
