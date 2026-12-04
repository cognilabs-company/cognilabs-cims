import { AlertTriangle, CalendarClock, CalendarX2, CheckCircle2, ExternalLink, Paperclip } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useLocale } from '../../../app/hooks/useLocale'
import type { UserOpenCardRecord } from '../../../shared/api/services/projects.service'
import { cn } from '../../../shared/lib/cn'
import { resolveMediaUrl } from '../../../shared/lib/media-url'
import { MemberAvatar } from '../../../shared/ui/member-avatar'
import { getPriorityConfig } from '../../projects/lib/format'
import { formatSpan } from '../../projects/lib/statusTime'
import { deadlineMs, deadlineState, imagesOf, overdueDays } from '../lib/taskState'

const UZ_MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek']
const tashkentParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

/** "13-dek, 18:00" (uz) / "13 дек., 18:00" / "13 Dec, 18:00" — in Tashkent. Browsers have no Uzbek short months. */
function formatDue(ms: number, dateOnly: boolean, locale: string) {
  const date = new Date(ms)
  const parts = Object.fromEntries(tashkentParts.formatToParts(date).map((part) => [part.type, part.value]))
  const time = dateOnly ? '' : `, ${parts.hour}:${parts.minute}`
  if (locale === 'uz') return `${parts.day}-${UZ_MONTHS[Number(parts.month) - 1]}${time}`
  const day = new Intl.DateTimeFormat(locale === 'ru' ? 'ru-RU' : 'en-GB', { timeZone: 'Asia/Tashkent', day: 'numeric', month: 'short' }).format(date)
  return `${day}${time}`
}
const plain = (value: string) => value.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()

/** One task: priority strip, title, project · board · status (with time in it), deadline state, people and pictures. */
export function TaskRow({ card, now, onOpen }: { card: UserOpenCardRecord; now: number; onOpen: (card: UserOpenCardRecord) => void }) {
  const { t, locale } = useLocale()
  const state = deadlineState(card, now)
  const priority = card.priority ? getPriorityConfig()[card.priority] : null
  const images = imagesOf(card)
  const attachments = card.images.length - images.length
  const names = card.assignees.map((person) => [person.name, person.surname].filter(Boolean).join(' ') || person.email)
  const units = { d: t('employee_tasks.unit.d', 'd'), h: t('employee_tasks.unit.h', 'h'), m: t('employee_tasks.unit.m', 'm') }
  const due = deadlineMs(card.due_date)
  const dateOnly = Boolean(card.due_date && /^\d{4}-\d{2}-\d{2}$/.test(card.due_date.trim()))
  const dueText = due === null ? '' : formatDue(due, dateOnly, locale)
  const description = card.description ? plain(card.description) : ''

  const deadline = state === 'done' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-dim)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--success-text)]">
      <CheckCircle2 size={12} />
      {card.completion_duration_seconds !== null
        ? t('employee_tasks.done_in', 'Done in {{time}}', { time: formatSpan(card.completion_duration_seconds, units) })
        : t('employee_tasks.done', 'Done')}
    </span>
  ) : state === 'overdue' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--danger-dim)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--danger-text)]" title={dueText}>
      <AlertTriangle size={12} />{t('employee_tasks.overdue_days', '{{count}} d overdue', { count: overdueDays(card, now) })}
    </span>
  ) : state === 'today' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--warning-dim)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--warning-text)]">
      <CalendarClock size={12} />{dateOnly ? t('employee_tasks.today', 'Today') : t('employee_tasks.today_at', 'Today, {{time}}', { time: dueText.split(', ').at(-1) ?? '' })}
    </span>
  ) : state === 'none' ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--muted-surface)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--muted)]">
      <CalendarX2 size={12} />{t('employee_tasks.no_deadline', 'No deadline')}
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--input-surface)] px-2 py-0.5 text-[11.5px] font-medium text-[var(--muted-strong)]">
      <CalendarClock size={12} />{dueText}
    </span>
  )

  const media = (
    <span className="flex items-center gap-2">
      {images.length ? (
        <span className="flex -space-x-2">
          {images.slice(0, 3).map((image) => (
            <img key={image.id || image.url} src={resolveMediaUrl(image.url_path ?? image.url) ?? image.url} alt="" loading="lazy" className="h-8 w-8 rounded-[8px] border-2 border-[var(--card)] bg-[var(--input-surface)] object-cover" />
          ))}
          {images.length > 3 ? <span className="grid h-8 w-8 place-items-center rounded-[8px] border-2 border-[var(--card)] bg-[var(--input-surface)] text-[11px] font-semibold text-[var(--muted-strong)]">+{images.length - 3}</span> : null}
        </span>
      ) : null}
      {attachments > 0 ? <span className="inline-flex items-center gap-0.5 text-[11.5px] text-[var(--muted)]"><Paperclip size={12} />{attachments}</span> : null}
      {card.assignees.length ? (
        <span className="flex -space-x-1.5" title={names.join(', ')} aria-label={names.join(', ')}>
          {card.assignees.slice(0, 3).map((person) => (
            <MemberAvatar key={person.id} name={person.name} surname={person.surname} imageUrl={person.profile_image} size="xs" className="ring-2 ring-[var(--card)]" />
          ))}
          {card.assignees.length > 3 ? <span className="grid h-6 w-6 place-items-center rounded-full bg-[var(--input-surface)] text-[10px] font-semibold text-[var(--muted-strong)] ring-2 ring-[var(--card)]">+{card.assignees.length - 3}</span> : null}
        </span>
      ) : null}
    </span>
  )

  return (
    <li className="group relative">
      <button
        type="button"
        onClick={() => onOpen(card)}
        className={cn('flex w-full items-start gap-3 px-3 py-3 text-left transition-colors hover:bg-[var(--row-hover)] sm:px-4', state === 'overdue' && 'bg-[var(--danger-dim)]/35')}
      >
        <span className="mt-0.5 w-1 shrink-0 self-stretch rounded-full" style={{ background: priority?.color ?? 'var(--border-hover)' }} title={priority?.label} />
        <span className="min-w-0 flex-1">
          <span className={cn('line-clamp-2 pr-7 text-[13.5px] leading-snug font-semibold', state === 'done' ? 'text-[var(--muted-strong)]' : 'text-[var(--foreground)]')}>{card.title || `#${card.id}`}</span>
          {description ? <span className="mt-0.5 line-clamp-1 text-[12px] text-[var(--muted)]">{description}</span> : null}
          <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
            <span className="max-w-[190px] truncate rounded-[7px] bg-[var(--blue-dim)] px-1.5 py-0.5 font-semibold text-[var(--blue-text)]" title={card.project_name}>{card.project_name || '—'}</span>
            <span className="max-w-[150px] truncate rounded-[7px] bg-[var(--input-surface)] px-1.5 py-0.5 font-medium text-[var(--muted-strong)]" title={card.board_name}>{card.board_name || '—'}</span>
            {card.column_name ? (
              <span className="inline-flex max-w-[200px] items-center gap-1 truncate rounded-[7px] border border-[var(--border)] px-1.5 py-0.5 font-semibold text-[var(--foreground)]">
                {card.column_name}
                {state !== 'done' && card.current_status_duration_seconds !== null ? <span className="font-medium text-[var(--muted)]">· {formatSpan(card.current_status_duration_seconds, units)}</span> : null}
              </span>
            ) : null}
            {priority ? <span className="font-medium text-[var(--muted)]">{priority.label}</span> : null}
          </span>
          <span className="mt-2 flex flex-wrap items-center justify-between gap-2 sm:hidden">{deadline}{media}</span>
        </span>

        <span className="hidden shrink-0 flex-col items-end gap-2 sm:flex">
          <span>{deadline}</span>
          {media}
          {names.length ? <span className="hidden max-w-[220px] truncate text-[11px] text-[var(--muted)] md:block">{names.join(', ')}</span> : null}
        </span>
      </button>
      <Link
        to={`/projects/${card.project_id}?board=${card.board_id}&card=${card.id}`}
        title={t('employee_tasks.open_board', 'Open on the board')}
        aria-label={t('employee_tasks.open_board', 'Open on the board')}
        className="absolute top-2.5 right-2 grid h-7 w-7 place-items-center rounded-full text-[var(--muted)] transition-opacity hover:bg-[var(--input-surface)] hover:text-[var(--primary)] lg:opacity-0 lg:group-hover:opacity-100 lg:focus-visible:opacity-100"
      >
        <ExternalLink size={14} />
      </Link>
    </li>
  )
}
