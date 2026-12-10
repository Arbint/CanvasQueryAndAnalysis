import { createContext, useContext, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { ApiError, api } from '../../api/client'
import { clearCanvasToken, getCanvasToken, setCanvasToken } from '../../lib/canvasToken'
import '../CourseSearch/PresetEditorModal.css'
import './TokenGate.css'

type GateState =
  | { kind: 'checking' }
  | { kind: 'ready'; browserToken: boolean }
  | { kind: 'needs-token'; error?: string }
  | { kind: 'blocked'; message: string }

/** True when the app runs on a token entered in this browser (not the server's). */
const BrowserTokenContext = createContext(false)
export const useUsesBrowserToken = () => useContext(BrowserTokenContext)

/** The server's error text: FastAPI's `detail`, or the raw body. */
function errorText(error: unknown): string {
  if (!(error instanceof ApiError)) return error instanceof Error ? error.message : 'Unknown error'
  try {
    const detail = (JSON.parse(error.message) as { detail?: unknown }).detail
    if (typeof detail === 'string') return detail
  } catch { /* not JSON */ }
  return error.message
}

/** Forgets the browser's token and starts over at the sign-in form. */
export function forgetCanvasToken() {
  clearCanvasToken()
  window.location.reload()
}

/**
 * Shows the app once it can reach Canvas. When the server has no
 * CANVAS_API_TOKEN, asks for the user's own token first.
 */
export function TokenGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<GateState>({ kind: 'checking' })

  useEffect(() => {
    let cancelled = false
    const check = async () => {
      try {
        const status = await api.getConnection()
        if (cancelled) return
        // The mock backend has no status endpoint and needs no token.
        if (!status || status.token_configured) {
          setState({ kind: 'ready', browserToken: false })
          return
        }
        if (!status.url_configured) {
          setState({ kind: 'blocked', message: 'CANVAS_API_URL is not set on the server. Set it in backend/.env (or the environment) and restart the backend.' })
          return
        }
        if (!getCanvasToken()) {
          setState({ kind: 'needs-token' })
          return
        }
        try {
          await api.verifyConnection()
          if (!cancelled) setState({ kind: 'ready', browserToken: true })
        } catch (error) {
          if (cancelled) return
          if (error instanceof ApiError && error.status === 401) {
            clearCanvasToken()
            setState({ kind: 'needs-token', error: 'The saved token no longer works. Enter a new one.' })
          } else {
            // Canvas unreachable for now: keep the token and let the app report errors.
            setState({ kind: 'ready', browserToken: true })
          }
        }
      } catch (error) {
        if (!cancelled) setState({ kind: 'blocked', message: `Can't reach the backend: ${errorText(error)}` })
      }
    }
    void check()
    return () => {
      cancelled = true
    }
  }, [])

  if (state.kind === 'ready') {
    return <BrowserTokenContext.Provider value={state.browserToken}>{children}</BrowserTokenContext.Provider>
  }

  return (
    <div className="preset-modal__backdrop token-gate">
      {state.kind === 'checking' && <div className="token-gate__checking">Connecting to Canvas…</div>}
      {state.kind === 'blocked' && (
        <div className="preset-modal" role="alert">
          <h2 className="preset-modal__title">Can't start</h2>
          <p className="token-gate__text">{state.message}</p>
        </div>
      )}
      {state.kind === 'needs-token' && (
        <TokenForm
          initialError={state.error}
          onAccepted={() => setState({ kind: 'ready', browserToken: true })}
        />
      )}
    </div>
  )
}

function TokenForm({ initialError, onAccepted }: { initialError?: string; onAccepted: () => void }) {
  const [token, setToken] = useState('')
  const [remember, setRemember] = useState(false)
  const [checking, setChecking] = useState(false)
  const [error, setError] = useState(initialError ?? '')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const value = token.trim()
    if (!value) return
    setChecking(true)
    setError('')
    try {
      await api.verifyConnection(value)
      setCanvasToken(value, remember)
      onAccepted()
    } catch (err) {
      setError(err instanceof ApiError && err.status === 401
        ? 'Canvas rejected this token. Check that it was copied in full and has not expired.'
        : `Could not check the token: ${errorText(err)}`)
      setChecking(false)
    }
  }

  return (
    <form className="preset-modal" onSubmit={(e) => void submit(e)} aria-label="Canvas API token">
      <h2 className="preset-modal__title">Canvas API token</h2>
      <p className="token-gate__text">
        The server has no <code>CANVAS_API_TOKEN</code>, so enter your own. Create one in Canvas under
        {' '}<strong>Account → Settings → Approved Integrations → New Access Token</strong>.
      </p>
      <label className="preset-modal__field">
        <span className="preset-modal__label">Token</span>
        <input
          type="password"
          autoFocus
          autoComplete="off"
          spellCheck={false}
          value={token}
          placeholder="Paste your Canvas access token"
          onChange={(e) => setToken(e.target.value)}
        />
      </label>
      <label className="token-gate__remember">
        <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} />
        Remember on this computer
      </label>
      <p className="token-gate__hint">
        {remember
          ? 'Kept in this browser until you choose Forget token.'
          : 'Kept until this browser is closed.'}
        {' '}The token is never stored on the server or in saved files.
      </p>
      {error && <p className="token-gate__error" role="alert">{error}</p>}
      <div className="preset-modal__actions">
        <button className="btn btn--primary" type="submit" disabled={checking || !token.trim()}>
          {checking ? 'Checking…' : 'Connect'}
        </button>
      </div>
    </form>
  )
}
