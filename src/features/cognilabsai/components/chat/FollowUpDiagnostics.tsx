import { useEffect, useState } from 'react'
import { Activity, ChevronDown, Loader2, RefreshCw } from 'lucide-react'
import { useLocale } from '../../../../app/hooks/useLocale'
import { cognilabsaiService, type FollowUpDecision, type FollowUpDecisionState, type FollowUpStatus } from '../../../../shared/api/services/cognilabsai.service'
import { getApiErrorMessage, getApiErrorStatus } from '../../../../shared/lib/api-error'
import { cn } from '../../../../shared/lib/cn'

/* Follow-up diagnostics in the conversation's info panel: does the chat have a lead, when the AI analyses the
   silence and when an approved follow-up goes out, and the latest persisted decisions with their delivery state.
   Read-only. A 404 / 403 (endpoint missing or no access) hides the block without a word. */

type Load =
  | { conversationId: number; status: 'loading' }
  | { conversationId: number; status: 'ready'; data: FollowUpStatus }
  | { conversationId: number; status: 'error'; message: string }
  | { conversationId: number; status: 'hidden' }

const STATE_TONE: Record<FollowUpDecisionState, string> = {
  pending: 'bg-[var(--blue-dim)] text-[var(--blue-text)]',
  approved: 'bg-[var(--lime-dim)] text-[var(--lime-text)]',
  sending: 'bg-[var(--violet-dim)] text-[var(--violet-text)]',
  sent: 'bg-[var(--success-dim)] text-[var(--success-text)]',
  skipped: 'bg-[var(--muted-surface)] text-[var(--muted-strong)]',
  cancelled: 'bg-[var(--muted-surface)] text-[var(--muted-strong)]',
  failed: 'bg-[var(--danger-dim)] text-[var(--danger-text)]',
  unknown: 'bg-[var(--warning-dim)] text-[var(--warning-text)]',
}

const COLLAPSED = 3
const TASHKENT = 'Asia/Tashkent'

/** Zoned timestamps are exact; a naive one ("2026-12-04T10:00:00") is UTC, as the backend stores it. */
function instantOf(value: string) {
  const text = value.trim()
  const naive = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(text)
  return new Date(naive ? `${text.replace(' ', 'T')}Z` : text)
}

/** "04.12 14:05" on the Tashkent clock (the year is added when it is not this year). */
function tashkentTime(value: string | null) {
  if (!value) return null
  const date = instantOf(value)
  if (Number.isNaN(date.getTime())) return value
  const format = new Intl.DateTimeFormat('en-GB', { timeZone: TASHKENT, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const parts = Object.fromEntries(format.formatToParts(date).map((part) => [part.type, part.value]))
  const thisYear = new Intl.DateTimeFormat('en-GB', { timeZone: TASHKENT, year: 'numeric' }).format(new Date())
  return `${parts.day}.${parts.month}${parts.year !== thisYear ? `.${parts.year}` : ''} ${parts.hour}:${parts.minute}`
}

const hours = (value: number) => String(Math.round(value * 10) / 10)

export function FollowUpDiagnostics({ conversationId }: { conversationId: number }) {
  const { t } = useLocale()
  const [load, setLoad] = useState<Load>({ conversationId, status: 'loading' })
  const [reloadKey, setReloadKey] = useState(0)
  const [refreshing, setRefreshing] = useState(false)
  const [showAll, setShowAll] = useState(false)

  useEffect(() => {
    let alive = true
    cognilabsaiService.getFollowUpStatus(conversationId)
      .then((data) => {
        if (!alive) return
        setLoad({ conversationId, status: 'ready', data })
        setRefreshing(false)
      })
      .catch((cause: unknown) => {
        if (!alive) return
        const status = getApiErrorStatus(cause)
        setLoad(status === 404 || status === 403 ? { conversationId, status: 'hidden' } : { conversationId, status: 'error', message: getApiErrorMessage(cause) })
        setRefreshing(false)
      })
    return () => { alive = false }
  }, [conversationId, reloadKey])

  // Another conversation was opened: never show the previous chat's decisions while the new ones load.
  const current: Load = load.conversationId === conversationId ? load : { conversationId, status: 'loading' }
  if (current.status === 'hidden') return null

  const stateLabel: Record<FollowUpDecisionState, string> = {
    pending: t('aichat.fu_diag.state.pending', 'Pending'),
    approved: t('aichat.fu_diag.state.approved', 'Approved'),
    skipped: t('aichat.fu_diag.state.skipped', 'Skipped'),
    sending: t('aichat.fu_diag.state.sending', 'Sending'),
    sent: t('aichat.fu_diag.state.sent', 'Sent'),
    cancelled: t('aichat.fu_diag.state.cancelled', 'Cancelled'),
    failed: t('aichat.fu_diag.state.failed', 'Failed'),
    unknown: t('aichat.fu_diag.state.unknown', 'Unknown'),
  }

  function refresh() {
    setRefreshing(true)
    setReloadKey((value) => value + 1)
  }

  const times = (item: FollowUpDecision) => [
    item.due_at ? t('aichat.fu_diag.due', 'Due {{time}}', { time: tashkentTime(item.due_at) ?? '' }) : null,
    item.next_attempt_at ? t('aichat.fu_diag.next_attempt', 'Next attempt {{time}}', { time: tashkentTime(item.next_attempt_at) ?? '' }) : null,
    item.updated_at ? t('aichat.fu_diag.updated', 'Updated {{time}}', { time: tashkentTime(item.updated_at) ?? '' }) : null,
  ].filter(Boolean).join(' · ')

  const items = current.status === 'ready' ? current.data.items : []
  const visible = showAll ? items : items.slice(0, COLLAPSED)

  return (
    <div className="mx-3 mt-1 mb-2 rounded-[12px] border border-[var(--tg-divider)] px-3 py-2.5">
      <div className="flex items-center gap-2">
        <Activity size={16} className="shrink-0 text-[var(--tg-secondary)]" />
        <p className="min-w-0 flex-1 text-[14px] font-semibold text-[var(--tg-text)]">{t('aichat.fu_diag.title', 'Diagnostics')}</p>
        <button
          type="button"
          onClick={refresh}
          disabled={current.status === 'loading' || refreshing}
          aria-label={t('common.refresh', 'Refresh')}
          title={t('common.refresh', 'Refresh')}
          className="grid h-8 w-8 place-items-center rounded-full text-[var(--tg-secondary)] hover:bg-[var(--tg-hover)] disabled:opacity-50"
        >
          <RefreshCw size={15} className={cn(refreshing && 'animate-spin')} />
        </button>
      </div>

      {current.status === 'loading' ? (
        <p className="flex items-center gap-2 py-1 text-[13px] text-[var(--tg-secondary)]"><Loader2 size={14} className="animate-spin" />{t('common.loading', 'Loading...')}</p>
      ) : current.status === 'error' ? (
        <p role="alert" className="py-1 text-[13px] break-words text-[var(--danger-text)]">{t('aichat.fu_diag.failed', 'Could not load the diagnostics')}: {current.message}</p>
      ) : (
        <>
          <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-[13px]">
            <dt className="text-[var(--tg-secondary)]">{t('aichat.fu_diag.lead', 'Lead')}</dt>
            <dd className="text-[var(--tg-text)]">{current.data.has_lead === null ? '—' : current.data.has_lead ? t('aichat.fu_diag.yes', 'Yes') : t('aichat.fu_diag.no', 'No')}</dd>
            <dt className="text-[var(--tg-secondary)]">{t('aichat.fu_diag.analysis', 'Analysis')}</dt>
            <dd className="text-[var(--tg-text)]">
              {current.data.analysis_after_hours === null ? '—' : t('aichat.fu_diag.analysis_after', 'after {{hours}} h of silence', { hours: hours(current.data.analysis_after_hours) })}
            </dd>
            <dt className="text-[var(--tg-secondary)]">{t('aichat.fu_diag.send', 'Sending')}</dt>
            <dd className="text-[var(--tg-text)]">
              {current.data.send_after_hours === null ? '—' : t('aichat.fu_diag.send_after', '{{hours}} h after the last message', { hours: hours(current.data.send_after_hours) })}
            </dd>
          </dl>

          <p className="mt-2.5 text-[12.5px] font-semibold text-[var(--tg-secondary)]">{t('aichat.fu_diag.decisions', 'Latest decisions')}</p>
          {items.length === 0 ? (
            <p className="py-1 text-[13px] text-[var(--tg-secondary)]">{t('aichat.fu_diag.no_decisions', 'No decisions yet')}</p>
          ) : (
            <ul className="mt-1.5 space-y-1.5">
              {visible.map((item, index) => {
                const when = times(item)
                return (
                  <li key={`${item.message_id ?? 'm'}-${item.updated_at ?? ''}-${index}`} className="rounded-[10px] bg-[var(--tg-hover)] px-2.5 py-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className={cn('inline-flex h-5 items-center rounded-full px-2 text-[11.5px] font-semibold', STATE_TONE[item.state])}>{stateLabel[item.state]}</span>
                      {item.should_send !== null ? (
                        <span className="text-[12.5px] text-[var(--tg-text)]">{item.should_send ? t('aichat.fu_diag.should_send', 'Send') : t('aichat.fu_diag.should_not_send', 'Do not send')}</span>
                      ) : null}
                      <span className="ml-auto text-[12px] text-[var(--tg-secondary)] tabular-nums">{t('aichat.fu_diag.attempts', 'Attempts: {{count}}', { count: item.attempts })}</span>
                    </div>
                    {item.reason ? <p className="mt-1 text-[13px] leading-snug break-words text-[var(--tg-text)]">{item.reason}</p> : null}
                    {when || item.message_id !== null ? (
                      <p className="mt-1 text-[12px] leading-snug text-[var(--tg-secondary)] tabular-nums" title={t('aichat.fu_diag.tz', 'Times in Tashkent (UTC+5)')} data-i18n-skip="true">
                        {[when, item.message_id !== null ? t('aichat.fu_diag.message', 'Message #{{id}}', { id: item.message_id }) : null].filter(Boolean).join(' · ')}
                      </p>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
          {items.length > COLLAPSED ? (
            <button type="button" onClick={() => setShowAll((value) => !value)} className="mt-1.5 inline-flex items-center gap-1 text-[13px] font-medium text-[var(--tg-primary)]">
              {showAll ? t('common.show_less', 'Show less') : t('aichat.fu_diag.show_all', 'Show all ({{count}})', { count: items.length })}
              <ChevronDown size={14} className={cn('transition-transform', showAll && 'rotate-180')} />
            </button>
          ) : null}
        </>
      )}
    </div>
  )
}
