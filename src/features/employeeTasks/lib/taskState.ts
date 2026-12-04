import type { UserOpenCardRecord } from '../../../shared/api/services/projects.service'

/* Deadline state of a task, judged in Asia/Tashkent (the backend's "today" and overdue boundaries). */

export type DeadlineState = 'done' | 'overdue' | 'today' | 'none' | 'upcoming'

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' })

/** "2026-12-04" in Tashkent. */
export function tashkentDay(ms: number) {
  return dayFormat.format(new Date(ms))
}

/** A date-only deadline ends with its day; a datetime deadline at its moment (zoneless = UTC). */
export function deadlineMs(value: string | null | undefined) {
  if (!value) return null
  const text = value.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return Date.parse(`${text}T23:59:59.999+05:00`)
  const zoned = /[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : `${text.replace(' ', 'T')}Z`
  const ms = Date.parse(zoned)
  return Number.isNaN(ms) ? null : ms
}

export function deadlineState(card: Pick<UserOpenCardRecord, 'due_date' | 'completed_at'>, now: number): DeadlineState {
  if (card.completed_at) return 'done'
  const due = deadlineMs(card.due_date)
  if (due === null) return 'none'
  if (due < now) return 'overdue'
  return tashkentDay(due) === tashkentDay(now) ? 'today' : 'upcoming'
}

/** Whole days a deadline is past (at least 1 once it is overdue). */
export function overdueDays(card: Pick<UserOpenCardRecord, 'due_date'>, now: number) {
  const due = deadlineMs(card.due_date)
  return due === null ? 0 : Math.max(1, Math.floor((now - due) / 86_400_000))
}

const IMAGE = /\.(png|jpe?g|gif|webp|avif|bmp|svg)(\?|$)/i

export function imagesOf(card: Pick<UserOpenCardRecord, 'images'>) {
  return card.images.filter((file) => {
    const url = file.url_path ?? file.url ?? ''
    return url.startsWith('data:image/') || IMAGE.test(url) || IMAGE.test(file.filename)
  })
}
