import { Fragment, useMemo, type ReactNode } from 'react'
import {
  ChartLineUpIcon,
  ClockIcon,
  HandshakeIcon,
  LightningIcon,
  TrophyIcon,
  TrayIcon,
  WarningCircleIcon,
} from '@phosphor-icons/react'
import { useLocale } from '../../../app/hooks/useLocale'
import { MetricTile } from '../../../shared/ui/metric-tile'
import { ErrorStateBlock } from '../../../shared/ui/state-block'
import { cn } from '../../../shared/lib/cn'
import { formatDealAmount } from '../lib/leadData'
import {
  LOST_STATUSES,
  PANEL_PERIODS,
  SOURCE_LABELS,
  type FunnelRow,
  type InterestRow,
  type PanelPeriod,
  type RejectionKey,
  type SalesPanelSummary,
} from '../lib/salesPanel'
import { formatClock, parseApiInstant, wallFromInstant } from '../lib/tashkentTime'
import { scoreTone } from '../../telephony/components/telephonyFormat'
import { CallAnalyticsCard, type CallAnalytics } from './CallAnalyticsCard'
import { ManagerQualityBoard } from './ManagerQualityBoard'
import type { CallActivity } from '../lib/callActivity'

type StatusMeta = { label: string; color: string }

type SalesPanelProps = {
  /** Normalized GET /crm/dashboard/summary?period=N; null until the first answer. */
  summary: SalesPanelSummary | null
  loading: boolean
  /** `summary` is the previous period's while the selected one loads. */
  stale?: boolean
  /** The summary request failed: an error with Retry is shown instead of numbers. */
  failed?: boolean
  onRetry: () => void
  period: PanelPeriod
  onPeriodChange: (period: PanelPeriod) => void
  statusMeta: (status: string) => StatusMeta
  onOpenCustomer: (customerId: number) => void
  onFocusStatus: (status: string) => void
  /** AI call grades of the period; null for users who may not see them (call quality is CEO-only). */
  callAnalytics?: CallAnalytics | null
  /** Calls of the period from /telephony/calls, for the manager quality board. */
  callActivity?: { data: CallActivity | null; loading: boolean } | null
}

const SOURCE_COLORS: Record<string, string> = {
  facebook_ads: '#2B59FF',
  ai_chat: '#8BC926',
  instagram: '#7C5CFC',
  telegram: '#229ED9',
  website: '#E8590C',
  other: '#8A90A2',
}
/** Colours for sources / industries the panel has no fixed colour for, in order of appearance. */
const PALETTE = ['#0FA5B5', '#D9A400', '#D6336C', '#5C7CFA', '#17924A', '#E8590C', '#7C5CFC', '#868E96']
const NEUTRAL = '#8A90A2'

const REASON_TONE: Record<string, string> = {
  payment_7d: '#E8590C',
  kp_tz_5d: '#7C5CFC',
  meeting_no_note_24h: '#0FA5B5',
  need_to_call_30m: '#D9A400',
}

/** Interest keys the earlier contract named; anything else is shown with the backend's own label. */
const INTEREST_FALLBACKS: Record<string, string> = { ai: 'AI integration', crm_erp: 'CRM and ERP systems', mobile_web: 'Mobile / web apps' }
const EMPTY_INTEREST = new Set(['', 'none', 'null', 'unknown', 'not_specified', 'other_unknown', 'missing'])

/** data_quality counts the panel has a label for; others are shown with the backend label or a readable key. */
const QUALITY_FALLBACKS: Record<string, string> = {
  duplicate_phones: 'Duplicate leads (same phone)',
  apostrophe_phones: "Phone starts with ' (Sheets import)",
  id_like_names: 'ID or number instead of a name',
  unassigned: 'Open leads without a responsible manager',
  platform_variants: 'Platform written differently',
  rejected_without_reason: 'Rejected without a reason',
  missing_interest: 'Leads without an industry',
  missing_industry: 'Leads without an industry',
  without_industry: 'Leads without an industry',
  missing_source: 'Leads without a source',
}

const readableKey = (key: string) => {
  const text = key.replace(/[_-]+/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function Card({ title, caption, children, className, action }: { title: string; caption?: string; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={cn('flex min-w-0 flex-col gap-4 rounded-[20px] border border-[var(--border)] bg-[var(--card)] p-4 sm:p-5', className)}>
      <header className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <h2 className="text-[16px] font-semibold tracking-[-0.01em] text-[var(--foreground)]">{title}</h2>
          {caption ? <span className="text-[12.5px] text-[var(--muted)]">{caption}</span> : null}
        </div>
        {action}
      </header>
      {children}
    </section>
  )
}

function Bar({ value, max, color }: { value: number; max: number; color: string }) {
  const width = max > 0 ? Math.max(value > 0 ? 3 : 0, (value / max) * 100) : 0
  return (
    <span className="block h-2.5 w-full overflow-hidden rounded-full bg-[var(--muted-surface)]">
      <span className="block h-full rounded-full transition-[width] duration-500" style={{ width: `${width}%`, background: color }} />
    </span>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-6 text-center text-[13px] text-[var(--muted)]">{children}</p>
}

const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0)
const fmtPct = (value: number) => `${value >= 10 || value === 0 ? Math.round(value) : value.toFixed(1)}%`
const dash = (value: number | null | undefined) => (value === null || value === undefined ? '—' : value)

/** Every day between two YYYY-MM-DD dates, both included. */
function daysBetween(from: string, to: string) {
  const days: string[] = []
  const start = Date.parse(`${from.slice(0, 10)}T00:00:00Z`)
  const end = Date.parse(`${to.slice(0, 10)}T00:00:00Z`)
  if (!Number.isFinite(start) || !Number.isFinite(end)) return days
  for (let ms = start; ms <= end && days.length < 400; ms += 86_400_000) days.push(new Date(ms).toISOString().slice(0, 10))
  return days
}

export function SalesPanel({ summary, loading, stale = false, failed = false, onRetry, period, onPeriodChange, statusMeta, onOpenCustomer, onFocusStatus, callAnalytics = null, callActivity = null }: SalesPanelProps) {
  const { t } = useLocale()

  const fmtMinutes = (minutes: number | null) => {
    if (minutes === null) return '—'
    if (minutes < 60) return t('crm.panel.unit.minutes', '{{count}} min', { count: Math.round(minutes) })
    if (minutes < 60 * 48) return t('crm.panel.unit.hours', '{{value}} h', { value: (minutes / 60).toFixed(1).replace('.', ',') })
    return t('crm.panel.unit.days', '{{count}} d', { count: Math.floor(minutes / 1440) })
  }
  const fmtDate = (iso: string | null) => {
    const ms = parseApiInstant(iso)
    if (!Number.isFinite(ms)) return '—'
    const wall = wallFromInstant(ms)
    const [, month, day] = wall.date.split('-')
    return `${day}.${month} ${formatClock(wall)}`
  }
  const fmtMoney = (value: number | null) => (value === null ? '—' : formatDealAmount(value))
  const sourceLabel = (source: string | null, label?: string | null) => {
    if (!source) return t('crm.panel.source.unknown', 'Unknown source')
    return SOURCE_LABELS[source] ? t(`crm.panel.source.${source}`, SOURCE_LABELS[source]) : label ?? source
  }

  /* colours for sources not in SOURCE_COLORS, stable for the whole panel */
  const extraSourceColors = useMemo(() => {
    const map = new Map<string, string>()
    const seen = [
      ...(summary?.sources.map((row) => row.source) ?? []),
      ...(summary?.daily_leads.flatMap((day) => Object.keys(day.by_source)) ?? []),
    ]
    for (const key of seen) if (!SOURCE_COLORS[key] && !map.has(key)) map.set(key, PALETTE[map.size % PALETTE.length])
    return map
  }, [summary])
  const sourceColor = (source: string | null) => (source ? SOURCE_COLORS[source] ?? extraSourceColors.get(source) ?? NEUTRAL : NEUTRAL)

  const daily = summary?.daily_leads
  const dailySources = useMemo(() => {
    const seen = new Set<string>()
    for (const day of daily ?? []) for (const key of Object.keys(day.by_source)) seen.add(key)
    const known = Object.keys(SOURCE_COLORS).filter((key) => seen.has(key))
    return [...known, ...[...seen].filter((key) => !SOURCE_COLORS[key])]
  }, [daily])
  const gaps = summary?.alert.gaps
  const gapDays = useMemo(() => new Set((gaps ?? []).flatMap((gap) => daysBetween(gap.from, gap.to))), [gaps])

  const periodTabs = (
    <div role="tablist" aria-label={t('crm.panel.period', 'Period')} className="inline-flex rounded-full border border-[var(--border)] bg-[var(--card)] p-1">
      {PANEL_PERIODS.map((value) => (
        <button
          key={value}
          type="button"
          role="tab"
          aria-selected={period === value}
          onClick={() => onPeriodChange(value)}
          className={cn(
            'min-h-9 rounded-full px-4 text-[13px] font-semibold transition-colors',
            period === value ? 'bg-[var(--primary)] text-white' : 'text-[var(--muted-strong)] hover:text-[var(--foreground)]',
          )}
        >
          {t('crm.panel.days', '{{count}} days', { count: value })}
        </button>
      ))}
    </div>
  )

  const header = (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-col">
        <h2 className="text-[20px] font-semibold tracking-[-0.02em] text-[var(--foreground)]">{t('crm.panel.title', 'Sales panel')}</h2>
        <span className="text-[12.5px] text-[var(--muted)]">
          {t('crm.panel.subtitle', 'All blocks follow the selected period · leads by the date they came in')}
          {summary?.generated_at && !failed ? ` · ${t('crm.panel.updated', 'updated {{at}}', { at: fmtDate(summary.generated_at) })}` : ''}
        </span>
      </div>
      {periodTabs}
    </div>
  )

  if (failed) {
    return (
      <div className="flex flex-col gap-4">
        {header}
        <ErrorStateBlock
          eyebrow={t('crm.panel.title', 'Sales panel')}
          title={t('crm.panel.failed.title', 'The sales panel could not be loaded')}
          description={t('crm.panel.failed.description', 'The dashboard summary request failed, so no numbers are shown. Try again.')}
          actionLabel={t('common.retry', 'Retry')}
          onAction={onRetry}
        />
      </div>
    )
  }

  if (!summary) {
    return (
      <div className="flex flex-col gap-4" aria-busy={loading}>
        {header}
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          {Array.from({ length: 6 }, (_, index) => (
            <div key={index} className="h-[104px] animate-pulse rounded-[14px] bg-[var(--muted-surface)]" />
          ))}
        </div>
        {!loading ? <p className="text-center text-[13px] text-[var(--muted)]">{t('customers.overview.no_data', 'No data for this period yet.')}</p> : null}
      </div>
    )
  }

  const { kpi, alert, funnel, attention, today_plan: todayPlan, managers, sources, interests, rejection_reasons: rejections, leads_by_hour: hours, data_quality: quality } = summary
  const total = kpi.new_leads
  const showAlert = alert.no_leads_24h || alert.gaps.length > 0 || Boolean(alert.message)
  const funnelTotal = total ?? funnel.reduce((sum, row) => sum + row.count, 0)
  const funnelMax = Math.max(1, ...funnel.map((row) => row.count))
  // A divider before the lost statuses when they close the configured order.
  let lostFrom = funnel.length
  while (lostFrom > 0 && LOST_STATUSES.has(funnel[lostFrom - 1].status)) lostFrom -= 1
  const realManagers = managers.filter((row) => row.id !== null)
  const unassignedRow = managers.find((row) => row.id === null) ?? null
  // The manager's AI call grade: matched by user id, or by name when the backend sends no id.
  const qualitySellers = callAnalytics?.stats?.bySeller ?? null
  const gradeOf = (row: { id: number | null; name: string }) => qualitySellers?.find((seller) => (seller.userId !== null && seller.userId === row.id) || seller.name.trim().toLowerCase() === row.name.trim().toLowerCase()) ?? null
  const sourceMax = Math.max(1, ...sources.map((row) => row.leads))
  const noAdSpend = sources.every((row) => row.ad_spend === null)
  const interestMax = Math.max(1, ...interests.map((row) => row.leads))
  const interestsHaveMeetings = interests.some((row) => row.meeting_plus !== null)
  const reasonMax = Math.max(1, ...rejections.items.map((row) => row.count))
  const dailyMax = Math.max(1, ...(daily ?? []).map((day) => day.total))
  const leadDays = (daily ?? []).filter((day) => day.total > 0)
  const avgPerLeadDay = leadDays.length ? Math.round(leadDays.reduce((sum, day) => sum + day.total, 0) / leadDays.length) : 0
  const hourTotal = hours ? hours.reduce((sum, value) => sum + value, 0) : 0
  const hourMax = Math.max(1, ...(hours ?? []))
  const eveningShare = hours ? pct(hours.slice(18).reduce((a, b) => a + b, 0) + hours[0], hourTotal) : 0
  const gapSource = alert.gaps.find((gap) => gap.source)?.source ?? summary.main_source

  const statusLook = (row: Pick<FunnelRow, 'status' | 'label' | 'color'>) => {
    const meta = statusMeta(row.status)
    return {
      // The app's translation of a system status wins; otherwise the catalog label from the answer.
      label: row.label ? t(`crm.status_label.${row.status.replace(/[^a-z0-9]/g, '')}`, row.label) : meta.label,
      color: row.color ?? meta.color,
    }
  }

  const reasonText = (item: (typeof attention)[number]) => {
    const status = statusMeta(item.status).label
    const age = fmtMinutes(item.age_minutes)
    switch (item.reason) {
      case 'need_to_call_30m':
        return t('crm.panel.attention.need_to_call', '{{status}} — not called for {{age}}', { status, age })
      case 'meeting_no_note_24h':
        return t('crm.panel.attention.meeting', '{{status}} — no note about the meeting result for {{age}}', { status, age })
      case 'kp_tz_5d':
        return t('crm.panel.attention.kp_tz', '{{status}} for more than 5 days', { status })
      case 'payment_7d':
        return t('crm.panel.attention.payment', '{{status}} for more than 7 days', { status })
      default:
        return item.reason_label ?? (item.status ? status : readableKey(item.reason))
    }
  }

  const rejectionLabel = (key: RejectionKey) =>
    t(`crm.panel.reject.${key}`, {
      no_answer: 'No answer / no contact',
      not_fit: 'Service does not fit',
      by_mistake: 'Left the form by mistake',
      solved_competitor: 'Solved / chose a competitor',
      small_turnover: 'Turnover too small',
      too_expensive: 'Too expensive',
      other: 'Other',
    }[key])

  const interestLabel = (row: InterestRow) => {
    const key = (row.key ?? '').trim().toLowerCase()
    if (EMPTY_INTEREST.has(key) && !row.label) return t('crm.panel.interests.not_specified', 'Not specified')
    if (row.label) return row.label
    return INTEREST_FALLBACKS[key] ? t(`crm.panel.service.${key}`, INTEREST_FALLBACKS[key]) : row.key ?? ''
  }
  const interestColor = (row: InterestRow, index: number) => {
    const key = (row.key ?? '').trim().toLowerCase()
    return EMPTY_INTEREST.has(key) && !row.label ? NEUTRAL : PALETTE[index % PALETTE.length]
  }

  const qualityLabel = (item: (typeof quality.items)[number]) => {
    if (item.key === 'duplicate_phones' && quality.duplicate_examples.length) {
      return t('crm.panel.quality.duplicates_example', 'Duplicate leads (same phone): {{example}}', {
        example: quality.duplicate_examples.map((row) => row.ids.map((id) => `#${id}`).join(' = ') || row.phone).join(', '),
      })
    }
    if (item.key === 'platform_variants' && quality.platform_values.length) {
      return t('crm.panel.quality.platforms', 'Platform written differently ({{values}})', { values: quality.platform_values.slice(0, 6).join(' / ') })
    }
    const keys: Record<string, string> = {
      duplicate_phones: 'crm.panel.quality.duplicates',
      apostrophe_phones: 'crm.panel.quality.apostrophe',
      id_like_names: 'crm.panel.quality.id_names',
      unassigned: 'crm.panel.quality.unassigned',
      rejected_without_reason: 'crm.panel.quality.no_reason',
      platform_variants: 'crm.panel.quality.platforms_plain',
      missing_interest: 'crm.panel.quality.no_industry',
      missing_industry: 'crm.panel.quality.no_industry',
      without_industry: 'crm.panel.quality.no_industry',
      missing_source: 'crm.panel.quality.no_source',
    }
    if (keys[item.key]) return t(keys[item.key], QUALITY_FALLBACKS[item.key])
    return item.label ?? QUALITY_FALLBACKS[item.key] ?? readableKey(item.key)
  }

  const newLeadsCaption = total !== null && kpi.new_leads_prev !== null
    ? t('crm.panel.kpi.new_leads_caption', '{{sign}}{{delta}} vs previous {{days}} days', { sign: total - kpi.new_leads_prev > 0 ? '+' : '', delta: total - kpi.new_leads_prev, days: period })
    : t('crm.panel.kpi.new_leads_caption_plain', 'last {{days}} days', { days: period })

  return (
    <div className="flex flex-col gap-4">
      {header}

      <div className={cn('flex flex-col gap-4 transition-opacity duration-200', stale && 'pointer-events-none opacity-60')} aria-busy={stale || loading}>
        {showAlert ? (
          <div role="alert" className="flex gap-3 rounded-[16px] border border-[var(--danger-border)] bg-[var(--danger-dim)] px-4 py-3 text-[var(--danger-text)]">
            <WarningCircleIcon size={22} weight="fill" className="mt-0.5 shrink-0" />
            <div className="flex min-w-0 flex-col gap-1 text-[13px] leading-snug">
              <b className="text-[14px]">
                {alert.no_leads_24h
                  ? t('crm.panel.alert.no_leads_24h', 'No new leads in the last 24 hours')
                  : alert.gaps.length > 0
                    ? t('crm.panel.alert.gaps_title', 'There were days without leads')
                    : alert.message}
              </b>
              {alert.message && (alert.no_leads_24h || alert.gaps.length > 0) ? <span>{alert.message}</span> : null}
              {alert.gaps.map((gap) => (
                <span key={`${gap.source ?? ''}-${gap.from}-${gap.to}`}>
                  {t('crm.panel.alert.gap', '{{from}} – {{to}}: {{days}} days without a single lead from {{source}}.', {
                    from: gap.from.slice(5, 10).split('-').reverse().join('.'),
                    to: gap.to.slice(5, 10).split('-').reverse().join('.'),
                    days: gap.days || daysBetween(gap.from, gap.to).length,
                    source: sourceLabel(gap.source ?? summary.main_source),
                  })}
                </span>
              ))}
              {alert.no_leads_24h || alert.gaps.length > 0 ? (
                <span>
                  {t('crm.panel.alert.last_lead', 'Last lead: {{at}}. Check the Google Sheets → CIMS sync and the ad status.', { at: fmtDate(alert.last_lead_at) })}
                </span>
              ) : null}
            </div>
          </div>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-6">
          <MetricTile label={t('crm.panel.kpi.new_leads', 'New leads')} value={dash(total)} caption={newLeadsCaption} icon={TrayIcon} accent="#2B59FF" />
          <MetricTile
            label={t('crm.panel.kpi.first_response', 'First contact (median)')}
            value={fmtMinutes(kpi.first_response_median_minutes)}
            caption={kpi.response_limit_minutes !== null ? t('crm.panel.kpi.first_response_caption', 'Target: {{count}} min', { count: kpi.response_limit_minutes }) : '—'}
            icon={ClockIcon}
            accent={kpi.first_response_median_minutes !== null && kpi.response_limit_minutes !== null && kpi.first_response_median_minutes > kpi.response_limit_minutes ? '#E03131' : '#17924A'}
          />
          <MetricTile
            label={kpi.response_limit_minutes !== null
              ? t('crm.panel.kpi.within_5m', 'Answered within {{count}} min', { count: kpi.response_limit_minutes })
              : t('crm.panel.kpi.within_limit', 'Answered in time')}
            value={kpi.responded_within_5m !== null && kpi.responded_count !== null ? `${kpi.responded_within_5m} / ${kpi.responded_count}` : '—'}
            caption={kpi.responded_within_5m !== null && kpi.responded_count !== null
              ? t('crm.panel.kpi.within_5m_caption', '{{percent}} of contacted leads', { percent: fmtPct(pct(kpi.responded_within_5m, kpi.responded_count)) })
              : '—'}
            icon={LightningIcon}
            accent="#D9A400"
          />
          <MetricTile
            label={t('crm.panel.kpi.open', 'Open leads')}
            value={dash(kpi.open_leads)}
            caption={t('crm.panel.kpi.open_caption', 'Not rejected and not finished')}
            icon={ChartLineUpIcon}
            accent="#0FA5B5"
            onClick={() => onFocusStatus('need_to_call')}
          />
          <MetricTile
            label={t('crm.panel.kpi.meeting_plus', 'Meeting and beyond')}
            value={dash(kpi.meeting_plus)}
            caption={kpi.meeting_plus !== null && total
              ? t('crm.panel.kpi.meeting_plus_caption', '{{percent}} of leads', { percent: fmtPct(pct(kpi.meeting_plus, total)) })
              : t('crm.panel.kpi.meeting_plus_hint', 'Reached a meeting stage')}
            icon={HandshakeIcon}
            accent="#7C5CFC"
            onClick={() => onFocusStatus('meeting_scheduled')}
          />
          <MetricTile
            label={t('crm.panel.kpi.won', 'Won deals')}
            value={dash(kpi.won)}
            caption={t('crm.panel.kpi.won_caption', 'Conversion {{percent}} · amount: {{amount}}', {
              percent: kpi.conversion_percent !== null ? fmtPct(kpi.conversion_percent) : '—',
              amount: kpi.won_amount !== null ? t('customers.lifecycle.amount_value', "{{amount}} so'm", { amount: formatDealAmount(kpi.won_amount) }) : '—',
            })}
            icon={TrophyIcon}
            accent="#E8590C"
            onClick={() => onFocusStatus('project_started')}
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <Card title={t('crm.panel.daily.title', 'Daily new leads')} caption={t('crm.panel.daily.caption', 'last {{count}} days, by source', { count: period })}>
            {!daily || daily.length === 0 ? (
              <Empty>{t('crm.panel.daily.empty', 'No daily lead counts in this period.')}</Empty>
            ) : (
              <>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-[var(--muted-strong)]">
                  {dailySources.map((source) => (
                    <span key={source} className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-[3px]" style={{ background: sourceColor(source) }} />
                      {sourceLabel(source)}
                    </span>
                  ))}
                  {gapDays.size > 0 ? (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-[3px] bg-[var(--danger-dim)] ring-1 ring-[var(--danger-border)]" />
                      {t('crm.panel.daily.gap_legend', 'no leads from {{source}}', { source: sourceLabel(gapSource) })}
                    </span>
                  ) : null}
                </div>
                <div className="overflow-x-auto">
                  <div className="flex h-[180px] items-end gap-[3px]" style={{ minWidth: daily.length * 9 }}>
                    {daily.map((day) => {
                      const bySource = dailySources.reduce((sum, source) => sum + (day.by_source[source] ?? 0), 0)
                      const rest = Math.max(0, day.total - bySource)
                      return (
                        <div
                          key={day.date}
                          title={`${day.date}: ${day.total}`}
                          className={cn('relative flex h-full min-w-[6px] flex-1 flex-col justify-end rounded-[4px]', gapDays.has(day.date) && 'bg-[var(--danger-dim)]')}
                        >
                          {rest > 0 ? <span className="block w-full first:rounded-t-[3px]" style={{ height: `${(rest / dailyMax) * 100}%`, background: NEUTRAL }} /> : null}
                          {dailySources.map((source) => {
                            const value = day.by_source[source] ?? 0
                            if (!value) return null
                            return <span key={source} className="block w-full first:rounded-t-[3px]" style={{ height: `${(value / dailyMax) * 100}%`, background: sourceColor(source) }} />
                          })}
                        </div>
                      )
                    })}
                  </div>
                  <div className="mt-1.5 flex gap-[3px] text-[10.5px] text-[var(--muted)]" style={{ minWidth: daily.length * 9 }}>
                    {daily.map((day, index) => (
                      <span key={day.date} className="min-w-[6px] flex-1 text-center">
                        {index % Math.ceil(daily.length / 10) === 0 ? Number(day.date.slice(8)) : ''}
                      </span>
                    ))}
                  </div>
                </div>
                <p className="text-[12px] text-[var(--muted)]">
                  {t('crm.panel.daily.footer', 'About {{avg}} leads a day on days with leads. Red zones: days with no leads from the main source.', { avg: avgPerLeadDay })}
                </p>
              </>
            )}
          </Card>

          <Card title={t('crm.panel.attention.title', 'Needs attention')} caption={String(attention.length)}>
            {attention.length === 0 ? (
              <Empty>{t('crm.panel.attention.empty', 'Nothing is stuck right now.')}</Empty>
            ) : (
              <ul className="flex max-h-[300px] flex-col gap-2 overflow-y-auto pr-1">
                {attention.map((item, index) => (
                  <li key={`${item.id ?? index}-${item.reason}`}>
                    <button
                      type="button"
                      disabled={item.id === null}
                      onClick={() => { if (item.id !== null) onOpenCustomer(item.id) }}
                      className="flex w-full items-start gap-3 rounded-[12px] border border-[var(--border-subtle)] px-3 py-2.5 text-left transition-colors hover:bg-[var(--card-hover)] disabled:cursor-default"
                    >
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full" style={{ background: REASON_TONE[item.reason] ?? '#E03131' }} />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate text-[13.5px] font-semibold text-[var(--foreground)]">{item.name}</span>
                        <span className="text-[12px] text-[var(--muted-strong)]">{reasonText(item)}</span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-1">
                        {item.age_minutes !== null ? (
                          <span className="rounded-full bg-[var(--danger-dim)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--danger-text)]">{fmtMinutes(item.age_minutes)}</span>
                        ) : null}
                        <span className="text-[11.5px] text-[var(--muted)]">{item.manager ?? t('crm.panel.unassigned', 'Unassigned')}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card
            title={t('crm.panel.funnel.title', 'Sales funnel')}
            caption={total !== null
              ? t('crm.panel.funnel.caption', '{{days}} days · {{count}} leads · current status', { days: period, count: total })
              : t('crm.panel.days', '{{count}} days', { count: period })}
          >
            {funnel.length === 0 ? (
              <Empty>{t('crm.panel.funnel.empty', 'No statuses in the answer.')}</Empty>
            ) : (
              <div className="flex flex-col gap-2.5">
                {funnel.map((row, index) => (
                  <Fragment key={row.status}>
                    {index === lostFrom && index > 0 ? <hr className="my-1 border-[var(--border-subtle)]" /> : null}
                    <FunnelBar row={row} max={funnelMax} total={funnelTotal} look={statusLook(row)} onClick={() => onFocusStatus(row.status)} />
                  </Fragment>
                ))}
              </div>
            )}
          </Card>

          <Card title={t('crm.panel.today.title', "Today's plan")} caption={t('crm.panel.today.caption', '{{count}} calls / meetings', { count: todayPlan.length })}>
            {todayPlan.length === 0 ? (
              <Empty>{t('customers.overview.no_callbacks', 'No callbacks scheduled for today.')}</Empty>
            ) : (
              <ul className="flex max-h-[420px] flex-col overflow-y-auto">
                {todayPlan.map((item, index) => (
                  <li key={`${item.id ?? 'x'}-${index}`} className="border-b border-[var(--border-subtle)] last:border-b-0">
                    <button
                      type="button"
                      disabled={item.id === null}
                      onClick={() => { if (item.id !== null) onOpenCustomer(item.id) }}
                      className="flex w-full gap-4 px-1 py-2.5 text-left hover:bg-[var(--card-hover)] disabled:cursor-default"
                    >
                      <span className="w-12 shrink-0 font-semibold tabular-nums text-[var(--foreground)]">{item.time ?? '—'}</span>
                      <span className="flex min-w-0 flex-col">
                        <span className="truncate text-[13.5px] font-medium text-[var(--foreground)]">{item.name}</span>
                        <span className="truncate text-[12px] text-[var(--muted)]">
                          {[item.status ? statusMeta(item.status).label : null, item.source ? sourceLabel(item.source) : null, item.manager ?? t('crm.panel.unassigned', 'Unassigned')].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <ManagerQualityBoard
          managers={realManagers}
          period={period}
          activity={callActivity?.data ?? null}
          activityLoading={Boolean(callActivity?.loading)}
          sellers={qualitySellers}
          fmtMinutes={fmtMinutes}
        />

        <Card title={t('crm.panel.managers.title', 'Managers')} caption={t('crm.panel.managers.caption', 'real users only · leads of the period')}>
          {realManagers.length === 0 && !unassignedRow ? (
            <Empty>{t('crm.panel.managers.empty', 'No managers in the answer.')}</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-[13px]">
                <thead>
                  <tr className="text-right text-[11.5px] font-medium text-[var(--muted)]">
                    <th className="py-2 pr-3 text-left font-medium">{t('crm.panel.managers.manager', 'Manager')}</th>
                    <th className="px-2 font-medium">{t('crm.panel.managers.assigned', 'Assigned leads')}</th>
                    <th className="px-2 font-medium">{t('crm.panel.managers.first_response', 'First contact, median')}</th>
                    <th className="px-2 font-medium">{t('crm.panel.managers.meeting_plus', 'Brought to a meeting')}</th>
                    <th className="px-2 font-medium">{t('crm.panel.managers.in_meeting', 'In meeting now')}</th>
                    <th className="px-2 font-medium" title={t('crm.panel.managers.kp_tz_hint', 'Commercial proposal / technical specification')}>{t('crm.panel.managers.kp_tz', 'Proposal / spec')}</th>
                    <th className="px-2 font-medium">{t('crm.panel.managers.payment', 'Payment pending')}</th>
                    <th className="px-2 font-medium">{t('crm.panel.managers.won', 'Won')}</th>
                    <th className="pl-2 font-medium">{t('crm.panel.managers.stale', 'Meetings without result')}</th>
                    {qualitySellers ? <th className="pl-3 font-medium">{t('crm.panel.managers.call_grade', 'AI call grade')}</th> : null}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {realManagers.map((row) => (
                    <tr key={row.id} className="border-t border-[var(--border-subtle)] text-right">
                      <td className="py-2.5 pr-3 text-left font-semibold text-[var(--foreground)]">{row.name || `#${row.id}`}</td>
                      <td className="px-2">{row.assigned}</td>
                      <td className="px-2">{fmtMinutes(row.first_response_median_minutes)}</td>
                      <td className="px-2">{row.meeting_plus}</td>
                      <td className="px-2">{dash(row.in_meeting)}</td>
                      <td className="px-2">{dash(row.kp_tz)}</td>
                      <td className="px-2">{dash(row.payment_pending)}</td>
                      <td className="px-2">{row.won}</td>
                      <td className="pl-2">
                        {row.stale_meetings !== null && row.stale_meetings > 0 ? (
                          <span className="rounded-full bg-[var(--danger-dim)] px-2 py-0.5 font-semibold text-[var(--danger-text)]">{row.stale_meetings}</span>
                        ) : dash(row.stale_meetings)}
                      </td>
                      {qualitySellers ? (
                        <td className="pl-3">
                          {(() => {
                            const grade = gradeOf(row)
                            if (!grade || grade.average === null) return <span className="text-[var(--muted)]">—</span>
                            const color = scoreTone(grade.average)
                            return (
                              <span title={t('crm.panel.calls_ai.calls_count', '{{count}} calls', { count: grade.count })} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold" style={{ color, background: `color-mix(in srgb, ${color} 13%, transparent)` }}>
                                {grade.average}<span className="text-[11px] font-normal opacity-80">· {grade.count}</span>
                              </span>
                            )
                          })()}
                        </td>
                      ) : null}
                    </tr>
                  ))}
                  {unassignedRow ? (
                    <tr className="border-t border-[var(--border-subtle)] text-right text-[var(--muted)]">
                      <td className="py-2.5 pr-3 text-left">{t('crm.panel.unassigned', 'Unassigned')}</td>
                      <td className={cn('px-2 font-semibold', unassignedRow.assigned > 0 && 'text-[var(--danger-text)]')}>{unassignedRow.assigned}</td>
                      <td colSpan={qualitySellers ? 8 : 7} className="pl-2">—</td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-[12px] text-[var(--muted)]">
            {t('crm.panel.managers.footer', 'The responsible person comes from "Assign sales manager" (users list), not from the assistant name — "Cognilabs AI" and "Facebook Ads" are sources, not managers.')}
          </p>
        </Card>

        {callAnalytics ? <CallAnalyticsCard data={callAnalytics} period={period} /> : null}

        <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
          <Card title={t('crm.panel.sources.title', 'Sources')} caption={t('crm.panel.days', '{{count}} days', { count: period })}>
            {sources.length === 0 ? (
              <Empty>{t('crm.panel.sources.empty', 'No leads by source in this period.')}</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[420px] text-[13px] tabular-nums">
                  <thead>
                    <tr className="text-right text-[11.5px] text-[var(--muted)]">
                      <th className="py-1 text-left font-medium">{t('crm.panel.sources.source', 'Source')}</th>
                      <th className="px-1.5 font-medium">{t('crm.panel.sources.leads', 'Leads')}</th>
                      <th className="px-1.5 font-medium">{t('crm.panel.sources.meeting_plus', 'Meeting+')}</th>
                      <th className="px-1.5 font-medium">{t('crm.panel.sources.rejected', 'Rejected')}</th>
                      <th className="px-1.5 font-medium">{t('crm.panel.sources.ad_spend', 'Ad spend')}</th>
                      <th className="pl-1.5 font-medium" title={t('crm.panel.sources.cpl_hint', 'Cost per lead')}>{t('crm.panel.sources.cpl', 'CPL')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sources.map((row) => (
                      <tr key={row.source} className="border-t border-[var(--border-subtle)] text-right">
                        <td className="py-2 pr-3 text-left">
                          <span className="block text-[var(--foreground)]">{sourceLabel(row.source, row.label)}</span>
                          <span className="mt-1 block max-w-[160px]"><Bar value={row.leads} max={sourceMax} color={sourceColor(row.source)} /></span>
                        </td>
                        <td className="px-1.5">{row.leads}</td>
                        <td className="px-1.5">
                          {row.meeting_plus !== null ? <>{row.meeting_plus} <span className="text-[11px] text-[var(--muted)]">{fmtPct(pct(row.meeting_plus, row.leads))}</span></> : '—'}
                        </td>
                        <td className="px-1.5">{dash(row.rejected)}</td>
                        <td className="px-1.5 text-[var(--muted-strong)]">{fmtMoney(row.ad_spend)}</td>
                        <td className="pl-1.5 text-[var(--muted-strong)]">{fmtMoney(row.cpl)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {noAdSpend ? (
              <p className="rounded-[12px] border border-dashed border-[var(--border)] px-3 py-2 text-[12px] text-[var(--muted)]">
                {t('crm.panel.sources.ad_spend_note', 'Ad spend is not connected yet, so spend and cost per lead show "—".')}
              </p>
            ) : null}
          </Card>

          <Card title={t('crm.panel.interests.title', 'Lead industries')} caption={t('crm.panel.interests.caption', 'from CRM lead data')}>
            {interests.length === 0 ? (
              <Empty>{t('crm.panel.interests.empty', 'No industry data on the leads of this period.')}</Empty>
            ) : (
              <div className="flex flex-col gap-3">
                {interests.map((row, index) => (
                  <div key={`${row.key ?? 'none'}-${index}`} className="flex items-center gap-3 text-[13px]">
                    <span className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="truncate text-[var(--foreground)]">{interestLabel(row)}</span>
                      <Bar value={row.leads} max={interestMax} color={interestColor(row, index)} />
                    </span>
                    <span className="w-9 text-right tabular-nums">{row.leads}</span>
                    {interestsHaveMeetings ? (
                      <span className="w-16 text-right tabular-nums text-[var(--success-text)]">
                        {row.meeting_plus !== null ? <>{row.meeting_plus} <span className="text-[11px]">{fmtPct(pct(row.meeting_plus, row.leads))}</span></> : '—'}
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            )}
            <p className="text-[12px] text-[var(--muted)]">
              {t('crm.panel.interests.footer', 'The industry stored on each lead in the CRM, not a verified breakdown by advertised service.')}
              {interestsHaveMeetings ? ` ${t('crm.panel.interests.meeting_column', 'Right column: reached a meeting.')}` : ''}
            </p>
          </Card>

          <Card
            title={t('crm.panel.reject.title', 'Why leads are rejected')}
            caption={rejections.with_reason !== null && rejections.total_rejected !== null
              ? t('crm.panel.reject.caption', '{{with}} of {{total}} have a reason', { with: rejections.with_reason, total: rejections.total_rejected })
              : undefined}
          >
            {rejections.items.length === 0 ? (
              <Empty>{t('crm.panel.reject.empty', 'No rejection reasons in this period.')}</Empty>
            ) : (
              <div className="flex flex-col gap-2.5">
                {rejections.items.map((row) => (
                  <div key={row.key ?? row.label ?? 'unknown'} className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_2.5rem] items-center gap-3 text-[13px]">
                    <span className="truncate text-[var(--foreground)]" title={row.label ?? undefined}>{row.key ? rejectionLabel(row.key) : row.label ?? rejectionLabel('other')}</span>
                    <Bar value={row.count} max={reasonMax} color={row.key === 'no_answer' ? NEUTRAL : '#E03131'} />
                    <span className="text-right tabular-nums">{row.count}</span>
                  </div>
                ))}
              </div>
            )}
            {rejections.total_rejected !== null && rejections.with_reason !== null && rejections.total_rejected > rejections.with_reason ? (
              <p className="rounded-[12px] border border-dashed border-[var(--border)] px-3 py-2 text-[12px] text-[var(--muted)]">
                {t('crm.panel.reject.missing', '{{count}} rejected leads have no reason. The reason is now required when rejecting.', { count: rejections.total_rejected - rejections.with_reason })}
              </p>
            ) : null}
          </Card>
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <Card title={t('crm.panel.hours.title', 'When leads come in')} caption={t('crm.panel.hours.caption', 'by hour (Tashkent)')}>
            {!hours || hourTotal === 0 ? (
              <Empty>{t('crm.panel.hours.empty', 'No hourly lead counts in this period.')}</Empty>
            ) : (
              <>
                <div className="flex h-[120px] items-end gap-[3px]">
                  {hours.map((value, hour) => (
                    <span
                      key={hour}
                      title={`${String(hour).padStart(2, '0')}:00 — ${value}`}
                      className="block flex-1 rounded-t-[3px]"
                      style={{ height: `${Math.max(value ? 4 : 1, (value / hourMax) * 100)}%`, background: hour >= 18 || hour === 0 ? '#2B59FF' : 'color-mix(in srgb, #2B59FF 40%, var(--muted-surface))' }}
                    />
                  ))}
                </div>
                <div className="flex justify-between text-[10.5px] text-[var(--muted)]">
                  {['00', '06', '12', '18', '23'].map((label) => <span key={label}>{label}</span>)}
                </div>
                <p className="text-[12px] text-[var(--muted)]">
                  {t('crm.panel.hours.footer', '{{percent}} of leads come between 18:00 and 01:00 — plan a morning call block for them.', { percent: fmtPct(eveningShare) })}
                </p>
              </>
            )}
          </Card>

          <Card title={t('crm.panel.quality.title', 'Data quality')}>
            {quality.items.length === 0 && quality.notes.length === 0 ? (
              <Empty>{t('crm.panel.quality.empty', 'The answer has no data-quality checks.')}</Empty>
            ) : (
              <ul className="flex flex-col">
                {quality.items.map((item) => (
                  <li key={item.key} className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] py-2 text-[13px] last:border-b-0">
                    <span className="min-w-0 text-[var(--foreground)]">{qualityLabel(item)}</span>
                    <span className={cn('shrink-0 font-semibold tabular-nums', item.value > 0 ? 'text-[var(--danger-text)]' : 'text-[var(--success-text)]')}>{item.value}</span>
                  </li>
                ))}
                {quality.notes.map((note) => (
                  <li key={note} className="border-b border-[var(--border-subtle)] py-2 text-[12.5px] text-[var(--muted-strong)] last:border-b-0">{note}</li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  )
}

function FunnelBar({ row, max, total, look, onClick }: { row: FunnelRow; max: number; total: number; look: StatusMeta; onClick: () => void }) {
  const percent = row.percent ?? pct(row.count, total)
  return (
    <button type="button" onClick={onClick} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_4.5rem] items-center gap-3 rounded-[8px] text-left text-[13px] hover:bg-[var(--card-hover)] sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)_5rem]">
      <span className="truncate text-[var(--foreground)]">{look.label}</span>
      <Bar value={row.count} max={max} color={look.color} />
      <span className="text-right tabular-nums">
        <b className="font-semibold">{row.count}</b> <span className="text-[11px] text-[var(--muted)]">{fmtPct(percent)}</span>
      </span>
    </button>
  )
}
