import { useEffect, useState } from 'react'
import { useRouteError } from 'react-router-dom'
import { useLocale } from './hooks/useLocale'
import { AsyncContentLoader } from '../shared/ui/async-content-loader'
import { StateBlock } from '../shared/ui/state-block'
import { CHUNK_RELOAD_KEY, canRecoverFromChunkError, isDynamicImportError, tryRecoverFromChunkError } from './lib/chunkRecovery'

export function RouteErrorBoundary() {
  const { t } = useLocale()
  const error = useRouteError()
  const isChunkError = isDynamicImportError(error)
  // A lazy part that missed the router's own recovery (drawers, tabs, widgets): reload once by itself.
  const [autoReload] = useState(() => isChunkError && canRecoverFromChunkError())
  const message = error instanceof Error ? error.message : t('app.error.unexpected', 'Unexpected application error')

  useEffect(() => {
    if (autoReload) tryRecoverFromChunkError()
  }, [autoReload])

  if (autoReload) {
    return <AsyncContentLoader variant="page" />
  }

  return (
    <div className="flex min-h-[60vh] items-center justify-center p-[22px]">
      <div className="w-full max-w-2xl">
        <StateBlock
          tone="error"
          eyebrow={isChunkError ? t('app.update.eyebrow', 'App update') : t('app.error.eyebrow', 'Application error')}
          title={isChunkError ? t('app.update.title', 'The app was updated. Please reload this page.') : t('app.error.title', 'Something went wrong')}
          description={isChunkError
            ? t('app.update.text', 'A new version was deployed while this page was open.')
            : message}
          actionLabel={t('app.reload', 'Reload page')}
          onAction={() => {
            if (typeof window !== 'undefined') {
              window.sessionStorage.removeItem(CHUNK_RELOAD_KEY)
              window.location.reload()
            }
          }}
        />
      </div>
    </div>
  )
}
