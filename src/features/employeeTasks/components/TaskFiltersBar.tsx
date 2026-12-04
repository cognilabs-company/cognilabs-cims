import { useEffect, useState } from 'react'
import { AlertTriangle, ArrowUpDown, Search, SlidersHorizontal, X } from 'lucide-react'
import { useLocale } from '../../../app/hooks/useLocale'
import type { EmployeeTaskBoard, EmployeeTaskProject, EmployeeTaskSummary } from '../../../shared/api/services/employeeTasks.service'
import { cn } from '../../../shared/lib/cn'
import { CalendarField } from '../../../shared/ui/calendar-field'
import { SelectField } from '../../../shared/ui/select-field'
import { getPriorityConfig } from '../../projects/lib/format'
import { activeFilterCount, PRIORITIES, SORTS, type TaskFilters } from '../lib/filters'

type Props = {
  filters: TaskFilters
  projects: EmployeeTaskProject[]
  boards: EmployeeTaskBoard[]
  summary: EmployeeTaskSummary | null
  /** On phones the filter panel folds away. */
  compact: boolean
  onChange: (patch: Partial<TaskFilters>) => void
  onClear: () => void
}

const chip = 'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12.5px] font-semibold transition-colors'
const chipOn = 'border-[var(--primary)] bg-[var(--blue-dim)] text-[var(--blue-text)]'
const chipOff = 'border-[var(--border)] bg-[var(--card)] text-[var(--muted-strong)] hover:border-[var(--border-hover)] hover:text-[var(--foreground)]'

const toggle = <T,>(list: T[], value: T) => (list.includes(value) ? list.filter((item) => item !== value) : [...list, value])

/** Search + sort, status tabs with counts, then projects, boards, priority, deadline range and "overdue only". */
export function TaskFiltersBar({ filters, projects, boards, summary, compact, onChange, onClear }: Props) {
  const { t } = useLocale()
  const [open, setOpen] = useState(false)
  const active = activeFilterCount(filters) - filters.statusNames.length
  const priorityConfig = getPriorityConfig()

  // Boards follow the chosen projects; a chosen board stays listed even if its project was unticked.
  const boardChoices = boards.filter((board) => !filters.projectIds.length || filters.projectIds.includes(board.projectId) || filters.boardIds.includes(board.id))
  const projectName = (id: number) => projects.find((project) => project.id === id)?.name

  const sortLabels: Record<string, string> = {
    smart: t('employee_tasks.sort.smart', 'Smart order'),
    due_asc: t('employee_tasks.sort.due_asc', 'Deadline: nearest first'),
    due_desc: t('employee_tasks.sort.due_desc', 'Deadline: latest first'),
    updated_desc: t('employee_tasks.sort.updated_desc', 'Recently updated'),
    created_desc: t('employee_tasks.sort.created_desc', 'Recently created'),
    priority: t('employee_tasks.sort.priority', 'Priority'),
  }

  const panel = (
    <div className="space-y-3">
      <div className="min-w-0 space-y-2">
        <p className="text-[11.5px] font-semibold tracking-[0.04em] text-[var(--muted)] uppercase">{t('employee_tasks.projects', 'Projects')}</p>
        {projects.length ? (
          <div className="flex flex-wrap gap-1.5">
            {projects.map((project) => {
              const on = filters.projectIds.includes(project.id)
              return (
                <button key={project.id} type="button" aria-pressed={on} onClick={() => onChange({ projectIds: toggle(filters.projectIds, project.id) })} className={cn(chip, on ? chipOn : chipOff)}>
                  <span className="max-w-[180px] truncate">{project.name}</span>
                  <span className={cn('tabular-nums', on ? 'text-[var(--blue-text)]/75' : 'text-[var(--muted)]')}>{project.openCount}/{project.taskCount}</span>
                </button>
              )
            })}
          </div>
        ) : <p className="text-[12.5px] text-[var(--muted)]">{t('employee_tasks.no_projects', 'No projects')}</p>}
      </div>

      <div className="flex min-w-0 flex-wrap items-end gap-x-5 gap-y-3">
        <label className="w-full min-w-0 space-y-1.5 sm:w-[240px]">
          <span className="block text-[11.5px] font-semibold tracking-[0.04em] text-[var(--muted)] uppercase">{t('employee_tasks.boards', 'Boards')}</span>
          <SelectField
            multiple
            searchable
            size="sm"
            value=""
            values={filters.boardIds.map(String)}
            onValuesChange={(values) => onChange({ boardIds: values.map(Number) })}
            options={boardChoices.map((board) => ({ value: String(board.id), label: board.name, hint: projectName(board.projectId) }))}
            placeholder={t('employee_tasks.all_boards', 'All boards')}
            emptyMessage={t('employee_tasks.no_boards', 'No boards')}
            aria-label={t('employee_tasks.boards', 'Boards')}
          />
        </label>
        <div className="min-w-0 space-y-1.5">
          <span className="block text-[11.5px] font-semibold tracking-[0.04em] text-[var(--muted)] uppercase">{t('employee_tasks.priority', 'Priority')}</span>
          <div className="flex flex-wrap gap-1.5">
            {/* high → low */}
            {PRIORITIES.map((priority) => {
              const on = filters.priorities.includes(priority)
              return (
                <button key={priority} type="button" aria-pressed={on} onClick={() => onChange({ priorities: toggle(filters.priorities, priority) })} className={cn(chip, on ? chipOn : chipOff)}>
                  <span className="h-2 w-2 rounded-full" style={{ background: priorityConfig[priority].color }} />
                  {priorityConfig[priority].label}
                  {summary ? <span className="text-[var(--muted)] tabular-nums">{summary.priorityCounts[priority] ?? 0}</span> : null}
                </button>
              )
            })}
          </div>
        </div>
        <div className="min-w-0 space-y-1.5 max-sm:w-full">
          <span className="block text-[11.5px] font-semibold tracking-[0.04em] text-[var(--muted)] uppercase">{t('employee_tasks.deadline', 'Deadline')}</span>
          <div className="flex flex-wrap items-center gap-2">
            <CalendarField className="w-[150px] max-sm:min-w-0 max-sm:flex-1" value={filters.deadlineFrom} max={filters.deadlineTo || undefined} onValueChange={(value) => onChange({ deadlineFrom: value })} placeholder={t('employee_tasks.from', 'From')} aria-label={t('employee_tasks.from', 'From')} />
            <span className="text-[var(--muted)]">—</span>
            <CalendarField className="w-[150px] max-sm:min-w-0 max-sm:flex-1" value={filters.deadlineTo} min={filters.deadlineFrom || undefined} onValueChange={(value) => onChange({ deadlineTo: value })} placeholder={t('employee_tasks.to', 'To')} aria-label={t('employee_tasks.to', 'To')} />
            <button type="button" aria-pressed={filters.overdueOnly} onClick={() => onChange({ overdueOnly: !filters.overdueOnly })} className={cn(chip, filters.overdueOnly ? 'border-[var(--danger-border)] bg-[var(--danger-dim)] text-[var(--danger-text)]' : chipOff)}>
              <AlertTriangle size={13} />{t('employee_tasks.overdue_only', 'Overdue only')}
            </button>
          </div>
        </div>
      </div>
    </div>
  )

  return (
    <section className="space-y-3 rounded-[18px] border border-[var(--border)] bg-[var(--card)] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <SearchBox value={filters.search} onChange={(search) => onChange({ search })} placeholder={t('employee_tasks.search', 'Search tasks, projects, boards')} />
        <SelectField
          size="sm"
          className="w-[210px] max-sm:flex-1"
          value={filters.sortBy}
          onValueChange={(value) => onChange({ sortBy: value as TaskFilters['sortBy'] })}
          options={SORTS.map((value) => ({ value, label: sortLabels[value] }))}
          leadingIcon={<ArrowUpDown size={14} />}
          aria-label={t('employee_tasks.sort.label', 'Sort')}
        />
        {compact ? (
          <button type="button" onClick={() => setOpen((value) => !value)} aria-expanded={open} className={cn(chip, 'h-9', open || active ? chipOn : chipOff)}>
            <SlidersHorizontal size={14} />{t('employee_tasks.filters', 'Filters')}{active ? <span className="tabular-nums">· {active}</span> : null}
          </button>
        ) : null}
        {activeFilterCount(filters) || filters.search ? (
          <button type="button" onClick={onClear} className="inline-flex h-9 items-center gap-1 rounded-full px-2.5 text-[12.5px] font-semibold text-[var(--muted-strong)] hover:bg-[var(--input-surface)] hover:text-[var(--foreground)]">
            <X size={14} />{t('employee_tasks.clear', 'Clear')}
          </button>
        ) : null}
      </div>

      {/* Status tabs: counts ignore the status filter, so every tab keeps its number. */}
      <div className="no-scrollbar -mx-3 flex gap-1.5 overflow-x-auto px-3" role="group" aria-label={t('employee_tasks.status', 'Status')}>
        <button type="button" aria-pressed={!filters.statusNames.length} onClick={() => onChange({ statusNames: [] })} className={cn(chip, !filters.statusNames.length ? chipOn : chipOff)}>
          {t('employee_tasks.all_statuses', 'All')}<span className="tabular-nums opacity-70">{summary?.total ?? ''}</span>
        </button>
        {(summary?.statusCounts ?? []).map(([name, count]) => {
          const on = filters.statusNames.includes(name)
          return (
            <button key={name} type="button" aria-pressed={on} onClick={() => onChange({ statusNames: toggle(filters.statusNames, name) })} className={cn(chip, on ? chipOn : chipOff)}>
              <span className="max-w-[160px] truncate">{name}</span><span className="tabular-nums opacity-70">{count}</span>
            </button>
          )
        })}
      </div>

      {!compact || open ? <div className={cn(compact && 'border-t border-[var(--border)] pt-3')}>{panel}</div> : null}
    </section>
  )
}

/** Search typed locally and sent after a short pause; follows the URL when it changes elsewhere. */
function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (value: string) => void; placeholder: string }) {
  const [text, setText] = useState(value)
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    setText(value)
  }
  useEffect(() => {
    if (text.trim() === value.trim()) return
    const timer = window.setTimeout(() => onChange(text), 350)
    return () => window.clearTimeout(timer)
  }, [text, value, onChange])

  return (
    <label className="relative min-w-[200px] flex-1 max-sm:basis-full">
      <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--muted)]" aria-hidden="true" />
      <input
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        maxLength={300}
        className="h-9 w-full rounded-full border border-[var(--border)] bg-[var(--input-surface)] pr-8 pl-9 text-[13px] text-[var(--foreground)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--primary)]"
      />
      {text ? (
        <button type="button" onClick={() => { setText(''); onChange('') }} aria-label={placeholder} className="absolute top-1/2 right-2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-full text-[var(--muted)] hover:bg-[var(--card)]">
          <X size={13} />
        </button>
      ) : null}
    </label>
  )
}
