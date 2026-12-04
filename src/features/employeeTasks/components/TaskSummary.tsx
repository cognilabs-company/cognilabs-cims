import { AlertTriangle, CalendarClock, CalendarX2, CheckCircle2, CircleDot, ListChecks } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useLocale } from '../../../app/hooks/useLocale'
import type { EmployeeTaskSummary } from '../../../shared/api/services/employeeTasks.service'
import { cn } from '../../../shared/lib/cn'

type Tone = 'neutral' | 'blue' | 'success' | 'danger' | 'warning' | 'muted'

const tones: Record<Tone, { icon: string; value: string }> = {
  neutral: { icon: 'bg-[var(--input-surface)] text-[var(--foreground)]', value: 'text-[var(--foreground)]' },
  blue: { icon: 'bg-[var(--blue-dim)] text-[var(--primary)]', value: 'text-[var(--foreground)]' },
  success: { icon: 'bg-[var(--success-dim)] text-[var(--success-text)]', value: 'text-[var(--foreground)]' },
  danger: { icon: 'bg-[var(--danger-dim)] text-[var(--danger-text)]', value: 'text-[var(--danger-text)]' },
  warning: { icon: 'bg-[var(--warning-dim)] text-[var(--warning-text)]', value: 'text-[var(--warning-text)]' },
  muted: { icon: 'bg-[var(--muted-surface)] text-[var(--muted-strong)]', value: 'text-[var(--foreground)]' },
}

type Props = {
  summary: EmployeeTaskSummary | null
  /** The overview failed: show dashes, not endless placeholders. */
  unavailable?: boolean
  overdueActive: boolean
  todayActive: boolean
  onOverdue: () => void
  onToday: () => void
}

/** Six counters; "overdue" and "due today" double as quick filters. */
export function TaskSummary({ summary, unavailable = false, overdueActive, todayActive, onOverdue, onToday }: Props) {
  const { t } = useLocale()
  const tiles: Array<{ key: string; label: string; value: number | undefined; tone: Tone; icon: LucideIcon; onClick?: () => void; active?: boolean }> = [
    { key: 'total', label: t('employee_tasks.total', 'All tasks'), value: summary?.total, tone: 'neutral', icon: ListChecks },
    { key: 'open', label: t('employee_tasks.open', 'Open'), value: summary?.open, tone: 'blue', icon: CircleDot },
    { key: 'done', label: t('employee_tasks.done', 'Done'), value: summary?.done, tone: 'success', icon: CheckCircle2 },
    { key: 'overdue', label: t('employee_tasks.overdue', 'Overdue'), value: summary?.overdue, tone: 'danger', icon: AlertTriangle, onClick: onOverdue, active: overdueActive },
    { key: 'today', label: t('employee_tasks.due_today', 'Due today'), value: summary?.dueToday, tone: 'warning', icon: CalendarClock, onClick: onToday, active: todayActive },
    { key: 'none', label: t('employee_tasks.no_deadline', 'No deadline'), value: summary?.withoutDeadline, tone: 'muted', icon: CalendarX2 },
  ]
  return (
    <div className="no-scrollbar -mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-0.5 lg:grid lg:grid-cols-3 lg:overflow-visible 2xl:grid-cols-6">
      {tiles.map(({ key, label, value, tone, icon: Icon, onClick, active }) => {
        const look = tones[tone]
        const body = (
          <>
            <span className={cn('grid h-8 w-8 shrink-0 place-items-center rounded-[10px]', look.icon)}><Icon size={16} aria-hidden="true" /></span>
            <span className="min-w-0">
              <span className="block truncate text-[11.5px] font-medium text-[var(--muted)]">{label}</span>
              {value === undefined && unavailable ? <span className="block text-[19px] leading-6 font-bold text-[var(--caption)]">—</span> : value === undefined ? <span className="skeleton mt-1 block h-5 w-10 rounded-[9px]" /> : <span className={cn('block text-[19px] leading-6 font-bold tabular-nums', value === 0 ? 'text-[var(--muted-strong)]' : look.value)}>{value}</span>}
            </span>
          </>
        )
        const frame = cn(
          'flex min-w-[148px] shrink-0 snap-start items-center gap-2.5 rounded-[16px] border bg-[var(--card)] px-3 py-2.5 text-left lg:min-w-0',
          active ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/15' : 'border-[var(--border)]',
        )
        return onClick ? (
          <button key={key} type="button" onClick={onClick} aria-pressed={active} className={cn(frame, 'transition-colors hover:border-[var(--border-hover)]')}>{body}</button>
        ) : (
          <div key={key} className={frame}>{body}</div>
        )
      })}
    </div>
  )
}
