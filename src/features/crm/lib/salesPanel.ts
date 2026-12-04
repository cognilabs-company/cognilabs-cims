/*
 * "Savdo paneli" (task #667) — every number on /crm for the selected 7 / 30 / 90-day window comes from ONE request:
 * GET /crm/dashboard/summary?period=7|30|90 (release 2026-12-02 §4). Nothing is counted in the browser.
 *
 * The inner shapes are not in OpenAPI, so `normalizeSalesSummary` reads them defensively: it accepts the names of the
 * release contract (daily_leads, leads_by_hour, interests, funnel value/label/color/order, sources ad_spend/cpl …) and
 * those of the earlier proposal in docs/CRM_DASHBOARD_SUMMARY_API.md (daily, hours, services …). A value the answer
 * does not carry stays null and is shown as "—", never as an invented 0.
 */
import { parseApiInstant, wallFromInstant, formatClock } from './tashkentTime'

export type PanelPeriod = 7 | 30 | 90

export const PANEL_PERIODS: PanelPeriod[] = [7, 30, 90]

/** Lost leads: shown under a divider when they close the funnel. */
export const LOST_STATUSES = new Set(['ndz', 'rejected'])

export const statusKey = (value: string | null | undefined) =>
  (value ?? '').trim().toLowerCase().replace(/[\s/-]+/g, '_')

/* ── sources ──────────────────────────────────────────────────────────── */

export const SOURCE_LABELS: Record<string, string> = {
  facebook_ads: 'Facebook Ads',
  ai_chat: 'AI chat',
  instagram: 'Instagram',
  telegram: 'Telegram',
  website: 'Website',
  other: 'Other',
}

/* ── rejection reasons (same categories as the reject dialog chips) ──── */

export type RejectionKey = 'no_answer' | 'not_fit' | 'by_mistake' | 'solved_competitor' | 'small_turnover' | 'too_expensive' | 'other'

export const REJECTION_ORDER: RejectionKey[] = ['no_answer', 'not_fit', 'by_mistake', 'solved_competitor', 'small_turnover', 'too_expensive', 'other']

/** Files a free-text reason (incl. the dialog's own chip texts in en / uz / ru) under one of the chip categories. */
export function rejectionKeyOf(reason: string): RejectionKey {
  const text = reason.toLowerCase()
  if (/javob berma|aloqa yo|ko'?tarma|не отвеч|не бер|no answer|stopped answer|ndz|trubka/.test(text)) return 'no_answer'
  if (/adash|ошиб|mistake|bilmasdan|tasodif/.test(text)) return 'by_mistake'
  if (/raqobat|boshqa kompaniya|конкурент|competitor|another company|hal bo'?l|решил/.test(text)) return 'solved_competitor'
  if (/oborot|оборот|turnover|kichik biznes|budjet|byudjet|бюджет|budget|pul yo/.test(text)) return 'small_turnover'
  if (/qimmat|narx|дорог|цен|price|expensive/.test(text)) return 'too_expensive'
  if (/mos emas|kerak emas|не нуж|не подход|not needed|not our|does ?n[o']?t fit|not fit|xizmat/.test(text)) return 'not_fit'
  return 'other'
}

const isRejectionKey = (value: string): value is RejectionKey => (REJECTION_ORDER as string[]).includes(value)

/* ── normalized summary ──────────────────────────────────────────────── */

export type SummaryLead = { id: number | null; name: string; status: string; manager: string | null; source: string | null }

export type AttentionItem = SummaryLead & {
  /** need_to_call_30m | meeting_no_note_24h | kp_tz_5d | payment_7d, or whatever the backend names it. */
  reason: string
  /** Ready-made text from the backend, if it sends one. */
  reason_label: string | null
  since: string | null
  age_minutes: number | null
}

export type PlanItem = SummaryLead & { recall_time: string | null; time: string | null }

export type FunnelRow = { status: string; label: string | null; color: string | null; order: number; count: number; percent: number | null }

export type ManagerRow = {
  /** null = the "unassigned" row. */
  id: number | null
  name: string
  assigned: number
  first_response_median_minutes: number | null
  meeting_plus: number
  in_meeting: number | null
  kp_tz: number | null
  payment_pending: number | null
  won: number
  stale_meetings: number | null
}

export type SourceRow = {
  source: string
  label: string | null
  leads: number
  meeting_plus: number | null
  rejected: number | null
  won: number | null
  /** Advertising spend is not ingested yet: null placeholders until it is. */
  ad_spend: number | null
  cpl: number | null
}

export type InterestRow = { key: string | null; label: string | null; leads: number; meeting_plus: number | null }

export type RejectionRow = { key: RejectionKey | null; label: string | null; count: number }

export type DailyRow = { date: string; total: number; by_source: Record<string, number> }

export type QualityItem = { key: string; label: string | null; value: number }

export type SalesPanelSummary = {
  period: number
  from: string | null
  to: string | null
  generated_at: string | null
  alert: {
    no_leads_24h: boolean
    last_lead_at: string | null
    gaps: Array<{ source: string | null; from: string; to: string; days: number }>
    message: string | null
  }
  kpi: {
    new_leads: number | null
    new_leads_prev: number | null
    first_response_median_minutes: number | null
    responded_count: number | null
    responded_within_5m: number | null
    response_limit_minutes: number | null
    open_leads: number | null
    meeting_plus: number | null
    won: number | null
    won_amount: number | null
    conversion_percent: number | null
  }
  daily_leads: DailyRow[]
  main_source: string | null
  funnel: FunnelRow[]
  attention: AttentionItem[]
  today_plan: PlanItem[]
  managers: ManagerRow[]
  sources: SourceRow[]
  interests: InterestRow[]
  rejection_reasons: { total_rejected: number | null; with_reason: number | null; items: RejectionRow[] }
  /** 24 values (Tashkent hours 00…23), or null when the answer has none. */
  leads_by_hour: number[] | null
  data_quality: {
    items: QualityItem[]
    duplicate_examples: Array<{ phone: string; ids: number[] }>
    platform_values: string[]
    notes: string[]
  }
}

type Loose = Record<string, unknown>

const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value)

function num(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)
  if (isObject(value)) return num(value.count ?? value.value ?? value.total)
  return null
}

function str(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return null
}

/** The first key of `keys` the object carries (null and missing are skipped). */
function first(source: Loose, keys: string[]): unknown {
  for (const key of keys) {
    if (source[key] !== undefined && source[key] !== null) return source[key]
  }
  return undefined
}

const numOf = (source: Loose, keys: string[]) => num(first(source, keys))
const strOf = (source: Loose, keys: string[]) => str(first(source, keys))

/** An array, or the array inside { items | data | results | rows }. */
function listOf(value: unknown): Loose[] {
  const list = Array.isArray(value)
    ? value
    : isObject(value)
      ? (['items', 'data', 'results', 'rows', 'list'].map((key) => value[key]).find(Array.isArray) as unknown[] | undefined) ?? []
      : []
  return list.filter(isObject)
}

/** A person may come as a string or as { id, name / full_name / name + surname }. */
function personName(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() || null
  if (isObject(value)) {
    const joined = [str(value.name), str(value.surname)].filter(Boolean).join(' ').trim()
    return str(value.full_name) ?? (joined || null) ?? str(value.email)
  }
  return null
}

function leadOf(item: Loose): SummaryLead {
  const id = numOf(item, ['id', 'customer_id', 'lead_id'])
  return {
    id,
    name: strOf(item, ['name', 'full_name', 'customer_name', 'lead_name']) ?? (id !== null ? `#${id}` : '—'),
    status: statusKey(strOf(item, ['status', 'current_status', 'status_value'])),
    manager: personName(first(item, ['manager', 'manager_name', 'sales_manager', 'sales_manager_name', 'assigned_to', 'assigned_to_name'])),
    source: strOf(item, ['source', 'source_key', 'platform']),
  }
}

/** "HH:MM" on the Tashkent clock. */
function tashkentClock(ms: number) {
  return formatClock(wallFromInstant(ms))
}

function normalizeAlert(raw: unknown): SalesPanelSummary['alert'] {
  if (typeof raw === 'string') return { no_leads_24h: false, last_lead_at: null, gaps: [], message: raw.trim() || null }
  const alert = isObject(raw) ? raw : {}
  const gaps = listOf(alert.gaps).flatMap((gap) => {
    const from = strOf(gap, ['from', 'start', 'date_from'])
    const to = strOf(gap, ['to', 'end', 'date_to']) ?? from
    if (!from || !to) return []
    return [{ source: strOf(gap, ['source', 'source_key']), from, to, days: numOf(gap, ['days', 'length']) ?? 0 }]
  })
  return {
    no_leads_24h: alert.no_leads_24h === true || alert.no_leads_last_24h === true,
    last_lead_at: strOf(alert, ['last_lead_at', 'last_lead']),
    gaps,
    message: strOf(alert, ['message', 'text', 'title']),
  }
}

function normalizeKpi(raw: unknown): SalesPanelSummary['kpi'] {
  const kpi = isObject(raw) ? raw : {}
  return {
    new_leads: numOf(kpi, ['new_leads', 'leads', 'total_leads']),
    new_leads_prev: numOf(kpi, ['new_leads_prev', 'prev_new_leads', 'previous_new_leads']),
    first_response_median_minutes: numOf(kpi, ['first_response_median_minutes', 'median_first_response_minutes']),
    responded_count: numOf(kpi, ['responded_count', 'responded']),
    responded_within_5m: numOf(kpi, ['responded_within_5m', 'responded_within_limit', 'responded_in_time']),
    response_limit_minutes: numOf(kpi, ['response_limit_minutes']),
    open_leads: numOf(kpi, ['open_leads', 'open']),
    meeting_plus: numOf(kpi, ['reached_meeting', 'meeting_plus']),
    won: numOf(kpi, ['won', 'won_deals']),
    won_amount: numOf(kpi, ['won_amount', 'deal_amount', 'won_deal_amount']),
    conversion_percent: numOf(kpi, ['conversion_percent', 'conversion']),
  }
}

function normalizeDaily(raw: unknown): DailyRow[] {
  return listOf(raw).flatMap((day) => {
    const date = strOf(day, ['date', 'day'])
    if (!date) return []
    const bySource: Record<string, number> = {}
    const sources = first(day, ['by_source', 'sources'])
    if (isObject(sources)) {
      for (const [key, value] of Object.entries(sources)) {
        const count = num(value)
        if (count !== null) bySource[key] = count
      }
    } else {
      for (const item of listOf(sources)) {
        const key = strOf(item, ['source', 'key'])
        const count = numOf(item, ['count', 'leads', 'total'])
        if (key && count !== null) bySource[key] = count
      }
    }
    const summed = Object.values(bySource).reduce((sum, value) => sum + value, 0)
    return [{ date: date.slice(0, 10), total: numOf(day, ['total', 'count', 'leads', 'new_leads']) ?? summed, by_source: bySource }]
  }).sort((a, b) => a.date.localeCompare(b.date))
}

/** The active status catalog in its configured `order` (ties keep the answer's order — Array.sort is stable). */
function normalizeFunnel(raw: unknown): FunnelRow[] {
  return listOf(raw)
    .map((row, index): FunnelRow => ({
      status: statusKey(strOf(row, ['value', 'status', 'key'])),
      label: strOf(row, ['label', 'name', 'display_name']),
      color: strOf(row, ['color']),
      order: numOf(row, ['order', 'position']) ?? 1000 + index,
      count: numOf(row, ['count', 'leads', 'total']) ?? 0,
      percent: numOf(row, ['percent', 'percentage', 'share']),
    }))
    .filter((row) => row.status)
    .sort((a, b) => a.order - b.order)
}

function normalizeAttention(raw: unknown, fetchedAt: number): AttentionItem[] {
  return listOf(raw).map((item) => {
    const since = strOf(item, ['since', 'status_since', 'entered_at', 'last_activity_at'])
    const sinceMs = parseApiInstant(since)
    const age = numOf(item, ['age_minutes', 'minutes', 'age'])
      ?? (numOf(item, ['age_seconds']) !== null ? (numOf(item, ['age_seconds']) as number) / 60 : null)
      ?? (Number.isFinite(sinceMs) ? Math.max(0, Math.round((fetchedAt - sinceMs) / 60_000)) : null)
    return {
      ...leadOf(item),
      reason: strOf(item, ['reason', 'rule', 'type', 'code']) ?? '',
      reason_label: strOf(item, ['reason_label', 'message', 'label', 'description']),
      since,
      age_minutes: age,
    }
  })
}

function normalizePlan(raw: unknown): PlanItem[] {
  return listOf(raw).map((item) => {
    const recall = strOf(item, ['recall_time', 'time_at', 'at', 'scheduled_at'])
    const recallMs = parseApiInstant(recall)
    const given = strOf(item, ['time'])
    return {
      ...leadOf(item),
      recall_time: recall,
      time: given && /^\d{1,2}:\d{2}/.test(given) ? given.slice(0, 5) : Number.isFinite(recallMs) ? tashkentClock(recallMs) : null,
    }
  })
}

function normalizeManagers(raw: unknown): ManagerRow[] {
  return listOf(raw).map((row) => {
    const id = numOf(row, ['id', 'user_id', 'manager_id'])
    return {
      id,
      name: personName(row) ?? strOf(row, ['manager', 'manager_name', 'user_name']) ?? '',
      assigned: numOf(row, ['assigned', 'leads', 'assigned_leads', 'total']) ?? 0,
      first_response_median_minutes: numOf(row, ['first_response_median_minutes', 'median_first_response_minutes']),
      meeting_plus: numOf(row, ['reached_meeting', 'meeting_plus']) ?? 0,
      in_meeting: numOf(row, ['in_meeting', 'meeting_scheduled']),
      kp_tz: numOf(row, ['kp_tz', 'creating_kp_tz']),
      payment_pending: numOf(row, ['payment_pending']),
      won: numOf(row, ['won', 'won_deals']) ?? 0,
      stale_meetings: numOf(row, ['stale_meetings', 'meetings_without_result']),
    }
  })
}

function normalizeSources(raw: unknown): SourceRow[] {
  return listOf(raw).map((row) => ({
    source: strOf(row, ['source', 'key', 'value', 'platform']) ?? 'other',
    label: strOf(row, ['label', 'name']),
    leads: numOf(row, ['leads', 'count', 'total']) ?? 0,
    meeting_plus: numOf(row, ['reached_meeting', 'meeting_plus']),
    rejected: numOf(row, ['rejected']),
    won: numOf(row, ['won']),
    ad_spend: numOf(row, ['ad_spend']),
    cpl: numOf(row, ['cpl']),
  }))
}

function normalizeInterests(raw: unknown): InterestRow[] {
  // A plain { "AI": 12, "CRM": 5 } map is accepted too.
  const rows = isObject(raw) && !listOf(raw).length && Object.values(raw).every((value) => num(value) !== null)
    ? Object.entries(raw).map(([key, value]) => ({ key, leads: value }) as Loose)
    : listOf(raw)
  return rows.map((row) => ({
    key: strOf(row, ['key', 'interest', 'industry', 'service', 'value']),
    label: strOf(row, ['label', 'name', 'title']),
    leads: numOf(row, ['leads', 'count', 'total']) ?? 0,
    meeting_plus: numOf(row, ['reached_meeting', 'meeting_plus']),
  }))
}

function normalizeRejections(raw: unknown): SalesPanelSummary['rejection_reasons'] {
  const box = isObject(raw) ? raw : {}
  const items = new Map<string, RejectionRow>()
  for (const item of listOf(Array.isArray(raw) ? raw : box.items)) {
    const count = numOf(item, ['count', 'leads', 'total']) ?? 0
    const rawKey = strOf(item, ['key', 'category'])
    const text = strOf(item, ['reason', 'label', 'text', 'name'])
    // A known category key is used as is; free text is filed under the same categories as the dialog chips.
    const key: RejectionKey | null = rawKey && isRejectionKey(rawKey) ? rawKey : text ? rejectionKeyOf(text) : rawKey ? 'other' : null
    const id = key ?? text ?? 'unknown'
    const current = items.get(id)
    items.set(id, { key, label: current?.label ?? (rawKey && isRejectionKey(rawKey) ? text : null), count: (current?.count ?? 0) + count })
  }
  const rank = (row: RejectionRow) => (row.key ? REJECTION_ORDER.indexOf(row.key) : REJECTION_ORDER.length)
  return {
    total_rejected: numOf(box, ['total_rejected', 'rejected', 'total']),
    with_reason: numOf(box, ['with_reason']),
    items: [...items.values()].filter((row) => row.count > 0).sort((a, b) => rank(a) - rank(b) || b.count - a.count),
  }
}

function normalizeHours(raw: unknown): number[] | null {
  if (Array.isArray(raw) && raw.length && raw.every((value) => (typeof value === 'number' || typeof value === 'string') && num(value) !== null)) {
    return Array.from({ length: 24 }, (_, hour) => num(raw[hour]) ?? 0)
  }
  const rows = listOf(raw)
  if (rows.length) {
    const hours = Array.from({ length: 24 }, () => 0)
    for (const row of rows) {
      const hour = numOf(row, ['hour', 'h'])
      if (hour !== null && hour >= 0 && hour < 24) hours[Math.floor(hour)] += numOf(row, ['count', 'leads', 'total']) ?? 0
    }
    return hours
  }
  if (isObject(raw)) {
    const hours = Array.from({ length: 24 }, (_, hour) => num(raw[String(hour)] ?? raw[String(hour).padStart(2, '0')]))
    return hours.some((value) => value !== null) ? hours.map((value) => value ?? 0) : null
  }
  return null
}

/** Every count the backend reports, in its own order; examples and value lists are kept for the labels. */
function normalizeQuality(raw: unknown): SalesPanelSummary['data_quality'] {
  const quality = isObject(raw) ? raw : {}
  const items: QualityItem[] = []
  const notes: string[] = []
  for (const [key, value] of Object.entries(quality)) {
    if (key === 'duplicate_examples' || key === 'platform_values') continue
    if (typeof value === 'string' && value.trim()) {
      notes.push(value.trim())
      continue
    }
    const count = num(value)
    if (count === null) continue
    items.push({ key, label: isObject(value) ? strOf(value, ['label', 'title']) : null, value: count })
  }
  if (Array.isArray(quality.notes)) notes.push(...quality.notes.map(str).filter((note): note is string => Boolean(note)))
  return {
    items,
    duplicate_examples: listOf(quality.duplicate_examples).map((row) => ({
      phone: strOf(row, ['phone', 'phone_number']) ?? '',
      ids: (Array.isArray(row.ids) ? row.ids : []).map(num).filter((id): id is number => id !== null),
    })),
    platform_values: (Array.isArray(quality.platform_values) ? quality.platform_values : []).map(str).filter((value): value is string => Boolean(value)),
    notes,
  }
}

/** The source with the most leads in the period (for the "no leads from …" day markers). */
function mainSourceOf(raw: Loose, sources: SourceRow[], daily: DailyRow[]) {
  const given = strOf(raw, ['main_source'])
  if (given) return given
  const best = [...sources].sort((a, b) => b.leads - a.leads)[0]
  if (best && best.leads > 0) return best.source
  const totals = new Map<string, number>()
  for (const day of daily) for (const [key, value] of Object.entries(day.by_source)) totals.set(key, (totals.get(key) ?? 0) + value)
  return [...totals.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/** Is this the dashboard summary at all (an object with at least one of its sections)? */
export function looksLikeSalesSummary(raw: unknown): raw is Loose {
  return isObject(raw) && ['kpi', 'funnel', 'daily_leads', 'daily', 'managers', 'sources', 'attention'].some((key) => key in raw)
}

/**
 * GET /crm/dashboard/summary → the panel's view model. `requested` is the period asked for (the answer's own
 * `period` wins when it has one); `fetchedAt` turns `since` into ages when the answer has no age.
 */
export function normalizeSalesSummary(raw: Loose, requested: PanelPeriod, fetchedAt: number): SalesPanelSummary {
  const period = isObject(raw.period) ? raw.period : null
  const daily = normalizeDaily(first(raw, ['daily_leads', 'daily']))
  const sources = normalizeSources(raw.sources)
  return {
    period: (period ? numOf(period, ['days', 'period', 'value']) : num(raw.period)) ?? requested,
    from: period ? strOf(period, ['from', 'start', 'date_from', 'start_date']) : null,
    to: period ? strOf(period, ['to', 'end', 'date_to', 'end_date']) : null,
    generated_at: strOf(raw, ['generated_at']),
    alert: normalizeAlert(raw.alert),
    kpi: normalizeKpi(raw.kpi),
    daily_leads: daily,
    main_source: mainSourceOf(raw, sources, daily),
    funnel: normalizeFunnel(raw.funnel),
    attention: normalizeAttention(raw.attention, fetchedAt),
    today_plan: normalizePlan(raw.today_plan),
    managers: normalizeManagers(raw.managers),
    sources,
    interests: normalizeInterests(first(raw, ['interests', 'services'])),
    rejection_reasons: normalizeRejections(raw.rejection_reasons),
    leads_by_hour: normalizeHours(first(raw, ['leads_by_hour', 'hours'])),
    data_quality: normalizeQuality(raw.data_quality),
  }
}
