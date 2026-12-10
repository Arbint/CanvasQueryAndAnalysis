/**
 * A Canvas API token entered in this browser, used when the server has no
 * CANVAS_API_TOKEN. Kept for this browser session (sessionStorage) unless the
 * user chose to remember it on this computer (localStorage). Never saved in
 * session or configuration files.
 */
const STORAGE_KEY = 'canvasApiToken'

function storages(): Storage[] {
  const found: Storage[] = []
  try { found.push(window.sessionStorage) } catch { /* unavailable */ }
  try { found.push(window.localStorage) } catch { /* unavailable */ }
  return found
}

export function getCanvasToken(): string | null {
  for (const storage of storages()) {
    const token = storage.getItem(STORAGE_KEY)
    if (token) return token
  }
  return null
}

export function setCanvasToken(token: string, remember: boolean) {
  clearCanvasToken()
  const storage = remember ? window.localStorage : window.sessionStorage
  storage.setItem(STORAGE_KEY, token.trim())
}

export function clearCanvasToken() {
  for (const storage of storages()) storage.removeItem(STORAGE_KEY)
}
