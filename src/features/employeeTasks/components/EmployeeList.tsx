import { AlertTriangle, RefreshCw, Search } from 'lucide-react'
import { useLocale } from '../../../app/hooks/useLocale'
import type { EmployeeTaskUser } from '../../../shared/api/services/employeeTasks.service'
import { cn } from '../../../shared/lib/cn'
import { MemberAvatar } from '../../../shared/ui/member-avatar'
import { Skeleton } from '../../../shared/ui/skeleton'
import { Switch } from '../../../shared/ui/switch'

type Props = {
  employees: EmployeeTaskUser[] | undefined
  loading: boolean
  failed: boolean
  selectedId: number | null
  search: string
  onSearch: (value: string) => void
  includeInactive: boolean
  onIncludeInactive: (value: boolean) => void
  onSelect: (id: number) => void
  onRetry: () => void
}

/** Employee picker: search, "show inactive", and one row per employee with open / overdue counts. */
export function EmployeeList({ employees, loading, failed, selectedId, search, onSearch, includeInactive, onIncludeInactive, onSelect, onRetry }: Props) {
  const { t } = useLocale()
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <label className="relative block">
        <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--muted)]" aria-hidden="true" />
        <input
          value={search}
          onChange={(event) => onSearch(event.target.value)}
          placeholder={t('employee_tasks.search_employee', 'Search employee')}
          aria-label={t('employee_tasks.search_employee', 'Search employee')}
          className="h-10 w-full rounded-[12px] border border-[var(--border)] bg-[var(--input-surface)] pr-3 pl-9 text-[13px] text-[var(--foreground)] outline-none placeholder:text-[var(--muted)] focus:border-[var(--primary)]"
        />
      </label>
      <div className="mt-2 flex items-center justify-between gap-2 px-1 text-[12px] text-[var(--muted-strong)]">
        <span>{t('employee_tasks.show_inactive', 'Show inactive')}</span>
        <Switch size="sm" checked={includeInactive} onChange={onIncludeInactive} label={t('employee_tasks.show_inactive', 'Show inactive')} />
      </div>

      <div className="custom-scrollbar -mx-1 mt-2 min-h-0 flex-1 overflow-y-auto px-1">
        {failed && !employees ? (
          <div className="rounded-[14px] bg-[var(--danger-dim)] p-3 text-[12.5px] text-[var(--danger-text)]">
            <p className="flex items-center gap-1.5 font-semibold"><AlertTriangle size={14} />{t('employee_tasks.employees_failed', 'Could not load employees')}</p>
            <button type="button" onClick={onRetry} className="mt-2 inline-flex items-center gap-1.5 font-semibold underline-offset-2 hover:underline">
              <RefreshCw size={13} />{t('employee_tasks.retry', 'Try again')}
            </button>
          </div>
        ) : loading && !employees ? (
          <div className="space-y-1.5">{Array.from({ length: 7 }, (_, index) => <Skeleton key={index} className="h-[54px]" rounded="lg" />)}</div>
        ) : employees && employees.length === 0 ? (
          <p className="px-2 py-6 text-center text-[12.5px] text-[var(--muted)]">{t('employee_tasks.no_employees', 'No employees found')}</p>
        ) : (
          <ul className={cn('space-y-1 transition-opacity', loading && 'opacity-60')}>
            {(employees ?? []).map((employee) => {
              const selected = employee.id === selectedId
              const fullName = [employee.name, employee.surname].filter(Boolean).join(' ') || employee.email
              return (
                <li key={employee.id}>
                  <button
                    type="button"
                    onClick={() => onSelect(employee.id)}
                    aria-current={selected ? 'true' : undefined}
                    className={cn(
                      'flex w-full items-center gap-2.5 rounded-[14px] px-2.5 py-2 text-left transition-colors',
                      selected ? 'bg-[var(--blue-dim)] ring-1 ring-[var(--blue-border)]' : 'hover:bg-[var(--input-surface)]',
                      !employee.isActive && 'opacity-60',
                    )}
                  >
                    <MemberAvatar name={employee.name} surname={employee.surname} imageUrl={employee.profileImage} size="sm" />
                    <span className="min-w-0 flex-1">
                      <span className={cn('block truncate text-[13px] font-semibold', selected ? 'text-[var(--blue-text)]' : 'text-[var(--foreground)]')}>{fullName}</span>
                      <span className="block truncate text-[11.5px] text-[var(--muted)]">
                        {[employee.roleName, t('employee_tasks.projects_count', '{{count}} projects', { count: employee.projectCount })].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5 text-[11px] font-semibold tabular-nums">
                      <span className="text-[var(--muted-strong)]" title={t('employee_tasks.open', 'Open')}>{employee.openCount}</span>
                      {employee.overdueCount > 0 ? (
                        <span className="rounded-full bg-[var(--danger-dim)] px-1.5 text-[var(--danger-text)]" title={t('employee_tasks.overdue', 'Overdue')}>{employee.overdueCount}</span>
                      ) : null}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </div>
  )
}
