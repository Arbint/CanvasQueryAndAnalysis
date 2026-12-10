import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TokenGate } from '../../src/components/TokenGate/TokenGate'
import { getCanvasToken } from '../../src/lib/canvasToken'

type Reply = { status: number; body: unknown }

function mockBackend(routes: Record<string, (headers: Record<string, string>) => Reply>) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname
    const handler = routes[path]
    const { status, body } = handler ? handler((init?.headers ?? {}) as Record<string, string>) : { status: 404, body: {} }
    return new Response(JSON.stringify(body), { status })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

describe('TokenGate', () => {
  beforeEach(() => {
    sessionStorage.clear()
    localStorage.clear()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('shows the app straight away when the server has a token', async () => {
    mockBackend({ '/api/connection': () => ({ status: 200, body: { token_configured: true, url_configured: true } }) })
    render(<TokenGate><div>the app</div></TokenGate>)
    expect(await screen.findByText('the app')).toBeInTheDocument()
  })

  it('shows the app with the mock backend (no status endpoint)', async () => {
    mockBackend({})
    render(<TokenGate><div>the app</div></TokenGate>)
    expect(await screen.findByText('the app')).toBeInTheDocument()
  })

  it('asks for a token, checks it with Canvas, and keeps it for the session', async () => {
    const fetchMock = mockBackend({
      '/api/connection': () => ({ status: 200, body: { token_configured: false, url_configured: true } }),
      '/api/connection/verify': (h) => (h['X-Canvas-Token'] === 'good'
        ? { status: 200, body: { ok: true } }
        : { status: 401, body: { detail: 'Canvas rejected this token' } }),
    })
    render(<TokenGate><div>the app</div></TokenGate>)
    const input = await screen.findByPlaceholderText(/paste your canvas access token/i)

    fireEvent.change(input, { target: { value: 'bad' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText(/canvas rejected this token/i)).toBeInTheDocument()
    expect(getCanvasToken()).toBeNull()

    fireEvent.change(input, { target: { value: 'good' } })
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    expect(await screen.findByText('the app')).toBeInTheDocument()
    expect(sessionStorage.getItem('canvasApiToken')).toBe('good')
    expect(localStorage.getItem('canvasApiToken')).toBeNull()
    expect(fetchMock).toHaveBeenCalled()
  })

  it('remembers the token on this computer when asked', async () => {
    mockBackend({
      '/api/connection': () => ({ status: 200, body: { token_configured: false, url_configured: true } }),
      '/api/connection/verify': () => ({ status: 200, body: { ok: true } }),
    })
    render(<TokenGate><div>the app</div></TokenGate>)
    fireEvent.change(await screen.findByPlaceholderText(/paste your canvas access token/i), { target: { value: 'tok' } })
    fireEvent.click(screen.getByLabelText(/remember on this computer/i))
    fireEvent.click(screen.getByRole('button', { name: 'Connect' }))
    await screen.findByText('the app')
    expect(localStorage.getItem('canvasApiToken')).toBe('tok')
  })

  it('uses a saved token without asking, and asks again if Canvas now rejects it', async () => {
    sessionStorage.setItem('canvasApiToken', 'expired')
    mockBackend({
      '/api/connection': () => ({ status: 200, body: { token_configured: false, url_configured: true } }),
      '/api/connection/verify': () => ({ status: 401, body: { detail: 'Canvas rejected this token' } }),
    })
    render(<TokenGate><div>the app</div></TokenGate>)
    expect(await screen.findByText(/saved token no longer works/i)).toBeInTheDocument()
    await waitFor(() => expect(getCanvasToken()).toBeNull())
  })

  it('explains when the server has no Canvas URL', async () => {
    mockBackend({ '/api/connection': () => ({ status: 200, body: { token_configured: false, url_configured: false } }) })
    render(<TokenGate><div>the app</div></TokenGate>)
    expect(await screen.findByText(/CANVAS_API_URL is not set/)).toBeInTheDocument()
  })
})
