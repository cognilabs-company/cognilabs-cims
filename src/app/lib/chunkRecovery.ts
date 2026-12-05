export const CHUNK_RELOAD_KEY = 'cims:chunk-reload'

/** A second automatic reload of the same page within this window means reloading does not help. */
const RETRY_WINDOW_MS = 30_000

export function isDynamicImportError(error: unknown) {
  if (!(error instanceof Error)) {
    return false
  }

  const message = error.message.toLowerCase()

  return (
    message.includes('failed to fetch dynamically imported module') // Chrome
    || message.includes('error loading dynamically imported module') // Firefox
    || message.includes('importing a module script failed') // Safari
    || message.includes('unable to preload css')
    || message.includes('expected a javascript')
    || message.includes('chunk')
  )
}

function lastAttempt(): { path: string; at: number } | null {
  try {
    const raw = window.sessionStorage.getItem(CHUNK_RELOAD_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as { path?: unknown; at?: unknown }
    return typeof parsed.path === 'string' && typeof parsed.at === 'number' ? { path: parsed.path, at: parsed.at } : null
  } catch {
    return null
  }
}

const currentPath = () => `${window.location.pathname}${window.location.search}`

/**
 * After a deploy the open tab still asks for old JS files that no longer exist: one reload picks up the new build.
 * Allowed again for the same page after a while, so every later deploy recovers too, never in a loop.
 */
export function canRecoverFromChunkError() {
  if (typeof window === 'undefined') return false
  const last = lastAttempt()
  return !last || last.path !== currentPath() || Date.now() - last.at > RETRY_WINDOW_MS
}

export function tryRecoverFromChunkError() {
  if (!canRecoverFromChunkError()) {
    return false
  }

  try {
    window.sessionStorage.setItem(CHUNK_RELOAD_KEY, JSON.stringify({ path: currentPath(), at: Date.now() }))
  } catch {
    // Storage blocked: without a guard a reload could repeat, so leave it to the user.
    return false
  }
  window.location.reload()
  return true
}

/** Vite reports failed preloads of lazy chunks (JS or CSS) here before the import itself fails. */
export function installChunkRecovery() {
  if (typeof window === 'undefined') return
  window.addEventListener('vite:preloadError', (event) => {
    if (tryRecoverFromChunkError()) event.preventDefault()
  })
}
