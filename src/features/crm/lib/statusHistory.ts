/*
 * GET /crm/customers/{id}/status-history (and /outbound-crm/…), release 2026-12-02 §2:
 *   { customer_id, current_status, current_status_since, current_status_duration_seconds, history_start_adjusted,
 *     items: [{ status, entered_at, left_at, duration_seconds, changed_by, changed_by_name, rejection_reason, change_id }] }
 *
 * Every step is timed from its OWN entered_at / left_at / duration_seconds — never from the next row. The open step
 * (left_at null) is timed from current_status_since / current_status_duration_seconds and keeps growing.
 * Zoneless timestamps are UTC (parseApiInstant). Older list shapes (from_status / to_status / changed_at …) still read.
 */
import { parseApiInstant } from './tashkentTime'

type Loose = Record<string, unknown>

const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value)

function text(value: unknown): string | null {
  if (typeof value === 'string' && value.trim()) return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (isObject(value)) return text(value.name ?? value.value ?? value.label ?? value.status)
  return null
}

function pick(entry: Loose, keys: string[]) {
  for (const key of keys) {
    const value = text(entry[key])
    if (value) return value
  }
  return null
}

/** Only names: `changed_by` is a user id, so it is used only when the backend sends it as an object with a name. */
function actorName(entry: Loose) {
  const named = pick(entry, ['changed_by_name', 'changed_by_full_name', 'user_full_name', 'user_name', 'actor_name', 'created_by_full_name'])
  if (named) return named
  const actor = entry.changed_by ?? entry.user ?? entry.actor
  if (!isObject(actor)) return null
  const joined = [text(actor.name), text(actor.surname)].filter(Boolean).join(' ').trim()
  return text(actor.full_name) ?? (joined || null)
}

function seconds(entry: Loose, keys: string[]) {
  for (const key of keys) {
    const value = entry[key]
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return key.includes('minute') ? value * 60 : key.includes('hour') ? value * 3600 : value
  }
  return null
}

function listOf(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  if (isObject(value)) {
    for (const key of ['items', 'history', 'status_history', 'data', 'results', 'changes']) {
      if (Array.isArray(value[key])) return value[key] as unknown[]
    }
  }
  return []
}

export type StatusStep = {
  id: string
  /** null for the first status a lead got when it was created. */
  from: string | null
  to: string
  /** When the lead entered `to` (epoch ms). */
  enteredAt: number
  /** When it left `to` (epoch ms); null for the open step. */
  leftAt: number | null
  /** Who moved it; null when the backend does not know. */
  by: string | null
  rejectionReason: string | null
  /** Closed steps: the backend's duration_seconds (or own left − entered). The open step is timed live by `liveDurationMs`. */
  durationMs: number
  current: boolean
}

export type StatusHistory = {
  /** Oldest first. */
  steps: StatusStep[]
  /** Since when the lead is in its current status (epoch ms), from current_status_since / duration / the open row. */
  currentSince: number | null
  /** The earliest step's start time was reconstructed by the backend (history_start_adjusted). */
  startAdjusted: boolean
}

/**
 * Reads the status-history answer. `receivedAt` is when it arrived, so current_status_duration_seconds can be
 * turned into a start time when current_status_since is missing.
 */
export function normalizeStatusHistory(raw: unknown, receivedAt = Date.now()): StatusHistory {
  const root = isObject(raw) ? raw : {}
  const rows = listOf(raw)
    .filter(isObject)
    .map((entry, index) => {
      const enteredRaw = pick(entry, ['entered_at', 'started_at', 'changed_at', 'created_at', 'timestamp', 'at', 'date'])
      const leftRaw = pick(entry, ['left_at', 'ended_at'])
      const hasLeftField = 'left_at' in entry || 'ended_at' in entry
      return {
        index,
        id: pick(entry, ['change_id', 'id']) ?? `step-${index}`,
        from: pick(entry, ['from_status', 'old_status', 'status_from', 'previous_status', 'from', 'old_status_name']),
        to: pick(entry, ['status', 'to_status', 'new_status', 'status_to', 'to', 'new_status_name', 'status_name']),
        enteredAt: parseApiInstant(enteredRaw),
        leftAt: leftRaw ? parseApiInstant(leftRaw) : null,
        open: hasLeftField ? !leftRaw : null,
        by: actorName(entry),
        rejectionReason: pick(entry, ['rejection_reason']),
        given: seconds(entry, ['duration_seconds', 'time_in_status_seconds', 'seconds_in_status', 'duration_minutes', 'duration_hours']),
      }
    })
    .filter((row): row is typeof row & { to: string } => Boolean(row.to) && Number.isFinite(row.enteredAt))
    // By entry time; rows entered at the same moment keep the backend's order.
    .sort((a, b) => a.enteredAt - b.enteredAt || a.index - b.index)

  // The open step: the newest row without left_at; in older shapes (no left_at at all) the newest row.
  let openIndex = -1
  rows.forEach((row, index) => { if (row.open === true) openIndex = index })
  if (openIndex < 0 && rows.length > 0 && rows.every((row) => row.open === null)) openIndex = rows.length - 1
  const steps: StatusStep[] = rows.map((row, index) => {
    const current = index === openIndex
    const own = row.leftAt !== null && Number.isFinite(row.leftAt) ? Math.max(0, row.leftAt - row.enteredAt) : null
    return {
      id: `${row.id}-${index}`,
      from: row.from ?? (index > 0 ? rows[index - 1].to : null),
      to: row.to,
      enteredAt: row.enteredAt,
      leftAt: row.leftAt !== null && Number.isFinite(row.leftAt) ? row.leftAt : null,
      by: row.by,
      rejectionReason: row.rejectionReason,
      durationMs: row.given !== null ? row.given * 1000 : own ?? Math.max(0, receivedAt - row.enteredAt),
      current,
    }
  })

  const since = parseApiInstant(text(root.current_status_since))
  const heldFor = seconds(root, ['current_status_duration_seconds'])
  const open = [...steps].reverse().find((step) => step.current) ?? null
  const currentSince = Number.isFinite(since)
    ? since
    : heldFor !== null
      ? receivedAt - heldFor * 1000
      : open?.enteredAt ?? null

  return { steps, currentSince, startAdjusted: root.history_start_adjusted === true }
}

/** How long a step lasted; the open step is counted from `currentSince` up to `now`, so it keeps growing. */
export function liveDurationMs(step: StatusStep, history: Pick<StatusHistory, 'currentSince'>, now: number) {
  if (!step.current) return step.durationMs
  const since = history.currentSince ?? step.enteredAt
  return Math.max(0, now - since)
}

/** Total time per status (a lead can come back to the same status). Longest first. */
export function timePerStatus(history: StatusHistory, now: number) {
  const totals = new Map<string, number>()
  for (const step of history.steps) totals.set(step.to, (totals.get(step.to) ?? 0) + liveDurationMs(step, history, now))
  return [...totals.entries()].map(([status, ms]) => ({ status, ms })).sort((a, b) => b.ms - a.ms)
}

/** 3 d 4 h · 5 h 12 min · 7 min · <1 min */
export function formatSpan(ms: number, unit: { d: string; h: string; m: string; lessMinute: string }) {
  const minutes = Math.floor(ms / 60_000)
  if (minutes < 1) return unit.lessMinute
  const days = Math.floor(minutes / 1440)
  const hours = Math.floor((minutes % 1440) / 60)
  const mins = minutes % 60
  if (days > 0) return hours ? `${days} ${unit.d} ${hours} ${unit.h}` : `${days} ${unit.d}`
  if (hours > 0) return mins ? `${hours} ${unit.h} ${mins} ${unit.m}` : `${hours} ${unit.h}`
  return `${mins} ${unit.m}`
}
