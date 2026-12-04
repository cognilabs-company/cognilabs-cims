import { useEffect, useState } from 'react'
import { ChevronDown, RefreshCw, Users } from 'lucide-react'
import { useLocale } from '../../../app/hooks/useLocale'
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/lib/api-error'
import { employeeTasksService } from '../../../shared/api/services/employeeTasks.service'
import type { UserOpenCardRecord } from '../../../shared/api/services/projects.service'
import { useAsyncData } from '../../../shared/hooks/useAsyncData'
import { useMediaQuery } from '../../../shared/hooks/useMediaQuery'
import { cn } from '../../../shared/lib/cn'
import { Dialog } from '../../../shared/ui/dialog'
import { MemberAvatar } from '../../../shared/ui/member-avatar'
import { Skeleton } from '../../../shared/ui/skeleton'
import { EmptyStateBlock, ErrorStateBlock } from '../../../shared/ui/state-block'
import { useAuth } from '../../auth/hooks/useAuth'
import { CardDetailModal } from '../../projects/components/CardDetailModal'
import { EmployeeList } from '../components/EmployeeList'
import { Pager } from '../components/Pager'
import { TaskFiltersBar } from '../components/TaskFiltersBar'
import { TaskRow } from '../components/TaskRow'
import { TaskSummary } from '../components/TaskSummary'
import { activeFilterCount, serializeFilters, toQuery, useTaskFilters } from '../lib/filters'
import { tashkentDay } from '../lib/taskState'

/**
 * /employee-tasks — one employee's tasks across all projects and boards.
 * With employee_tasks.view any employee can be picked; otherwise the page shows the user's own tasks (projects.view).
 */
export function EmployeeTasksPage() {
  const { t } = useLocale()
  const { user, can } = useAuth()
  const canPickEmployees = can('employee_tasks', 'view')
  const isDesktop = useMediaQuery('(min-width: 1024px)')
  const { filters, update, selectEmployee, clear } = useTaskFilters()
  const [employeeSearch, setEmployeeSearch] = useState('')
  const [employeeQuery, setEmployeeQuery] = useState('')
  const [includeInactive, setIncludeInactive] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [openCard, setOpenCard] = useState<UserOpenCardRecord | null>(null)
  const [now, setNow] = useState(() => Date.now())

  // Overdue / due-today states move with the clock.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    const timer = window.setTimeout(() => setEmployeeQuery(employeeSearch.trim()), 300)
    return () => window.clearTimeout(timer)
  }, [employeeSearch])

  // The employee list exists only for employee_tasks.view.
  const employees = useAsyncData(
    () => employeeTasksService.employees({ search: employeeQuery, includeInactive }),
    [employeeQuery, includeInactive, canPickEmployees],
    { enabled: canPickEmployees },
  )

  const requestedEmployee = canPickEmployees ? filters.employeeId : null
  const queryKey = serializeFilters({ ...filters, employeeId: requestedEmployee }).toString()
  const overview = useAsyncData(() => employeeTasksService.overview(toQuery(filters, requestedEmployee)), [queryKey])
  const data = overview.data
  const showPicker = canPickEmployees && data?.canViewAll !== false
  const selectedId = data?.employee?.id ?? requestedEmployee ?? user?.id ?? null
  const listed = employees.data?.employees.find((employee) => employee.id === selectedId)
  const person = listed ?? (data?.employee ? { ...data.employee, profileImage: null, roleName: null } : null)
  const personName = person ? [person.name, person.surname].filter(Boolean).join(' ') || person.email : ''
  const today = tashkentDay(now)
  const loadingFirst = overview.isLoading && !data
  const errorStatus = overview.isError ? getApiErrorStatus(overview.error) : null

  function pickEmployee(id: number) {
    setPickerOpen(false)
    selectEmployee(id === user?.id ? null : id)
  }

  const employeeList = (
    <EmployeeList
      employees={employees.data?.employees}
      loading={employees.isLoading}
      failed={employees.isError}
      selectedId={selectedId}
      search={employeeSearch}
      onSearch={setEmployeeSearch}
      includeInactive={includeInactive}
      onIncludeInactive={setIncludeInactive}
      onSelect={pickEmployee}
      onRetry={() => void employees.refetch()}
    />
  )

  return (
    <div className="page-enter">
      <div className={cn('grid items-start gap-[18px]', showPicker && 'lg:grid-cols-[288px_minmax(0,1fr)]')}>
        {showPicker && isDesktop ? (
          <aside className="sticky top-3 flex h-[calc(100dvh-var(--header-h,76px)-36px)] min-h-[420px] flex-col rounded-[18px] border border-[var(--border)] bg-[var(--card)] p-3">
            <p className="mb-2.5 flex items-center justify-between px-1 text-[12px] font-semibold tracking-[0.04em] text-[var(--muted)] uppercase">
              <span className="flex items-center gap-1.5"><Users size={14} />{t('employee_tasks.employees', 'Employees')}</span>
              {employees.data ? <span className="tabular-nums">{employees.data.totalCount}</span> : null}
            </p>
            {employeeList}
          </aside>
        ) : null}

        <div className="min-w-0 space-y-3">
          {/* Who */}
          <div className="flex items-center gap-3 rounded-[18px] border border-[var(--border)] bg-[var(--card)] px-3.5 py-3">
            {person ? (
              <MemberAvatar name={person.name} surname={person.surname} imageUrl={person.profileImage} size="md" />
            ) : <Skeleton className="h-10 w-10" rounded="full" />}
            <div className="min-w-0 flex-1">
              {person ? (
                <p className="truncate text-[15px] font-bold text-[var(--foreground)]">{personName}</p>
              ) : loadingFirst ? <Skeleton className="h-4 w-40" rounded="sm" /> : (
                <p className="truncate text-[15px] font-bold text-[var(--foreground)]">{t('employee_tasks.my_tasks', 'My tasks')}</p>
              )}
              <p className="truncate text-[12px] text-[var(--muted)]">
                {showPicker
                  ? [listed?.roleName, person?.email].filter(Boolean).join(' · ')
                  : t('employee_tasks.own_only', 'Your tasks across all projects')}
              </p>
            </div>
            {showPicker && !isDesktop ? (
              <button type="button" onClick={() => setPickerOpen(true)} className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-[var(--border)] px-3 text-[12.5px] font-semibold text-[var(--foreground)] hover:bg-[var(--input-surface)]">
                <Users size={14} />{t('employee_tasks.change_employee', 'Employee')}<ChevronDown size={14} />
              </button>
            ) : null}
            <button
              type="button"
              onClick={() => void overview.refetch()}
              aria-label={t('employee_tasks.refresh', 'Refresh')}
              title={t('employee_tasks.refresh', 'Refresh')}
              className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[var(--muted-strong)] hover:bg-[var(--input-surface)] hover:text-[var(--foreground)]"
            >
              <RefreshCw size={15} className={cn(overview.isLoading && 'animate-spin')} />
            </button>
          </div>

          <TaskSummary
            summary={data?.summary ?? null}
            unavailable={overview.isError && !data}
            overdueActive={filters.overdueOnly}
            todayActive={filters.deadlineFrom === today && filters.deadlineTo === today}
            onOverdue={() => update({ overdueOnly: !filters.overdueOnly })}
            onToday={() => (filters.deadlineFrom === today && filters.deadlineTo === today ? update({ deadlineFrom: '', deadlineTo: '' }) : update({ deadlineFrom: today, deadlineTo: today }))}
          />

          <TaskFiltersBar
            filters={filters}
            projects={data?.projects ?? []}
            boards={data?.boards ?? []}
            summary={data?.summary ?? null}
            compact={!isDesktop}
            onChange={update}
            onClear={clear}
          />

          <section className="relative overflow-hidden rounded-[18px] border border-[var(--border)] bg-[var(--card)]">
            {overview.isLoading && data ? <span className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-[var(--primary)]" aria-hidden="true" /> : null}
            {overview.isError ? (
              <ErrorStateBlock
                className="m-3"
                eyebrow={t('employee_tasks.error_eyebrow', 'Tasks')}
                title={errorStatus === 403 ? t('employee_tasks.forbidden', 'You cannot see this employee’s tasks') : t('employee_tasks.load_failed', 'Could not load tasks')}
                description={errorStatus === 403 ? undefined : getApiErrorMessage(overview.error)}
                actionLabel={t('employee_tasks.retry', 'Try again')}
                onAction={() => void overview.refetch()}
              />
            ) : loadingFirst ? (
              <div className="space-y-px">{Array.from({ length: 6 }, (_, index) => <Skeleton key={index} className="m-3 h-[64px]" rounded="lg" />)}</div>
            ) : data && data.cards.length === 0 ? (
              <EmptyStateBlock
                className="m-3"
                eyebrow={t('employee_tasks.error_eyebrow', 'Tasks')}
                title={activeFilterCount(filters) || filters.search ? t('employee_tasks.empty_filtered', 'No tasks match these filters') : t('employee_tasks.empty', 'No tasks yet')}
                actionLabel={activeFilterCount(filters) || filters.search ? t('employee_tasks.clear', 'Clear') : undefined}
                onAction={activeFilterCount(filters) || filters.search ? clear : undefined}
              />
            ) : data ? (
              <>
                <ul className={cn('divide-y divide-[var(--border)] transition-opacity', overview.isLoading && 'opacity-60')}>
                  {data.cards.map((card) => <TaskRow key={card.id} card={card} now={now} onOpen={setOpenCard} />)}
                </ul>
                <Pager
                  page={data.page}
                  totalPages={data.totalPages}
                  totalCount={data.totalCount}
                  pageSize={data.pageSize}
                  onPage={(page) => update({ page: Math.min(Math.max(1, page), data.totalPages) })}
                  onPageSize={(pageSize) => update({ pageSize })}
                />
              </>
            ) : null}
          </section>
        </div>
      </div>

      {showPicker && !isDesktop ? (
        <Dialog open={pickerOpen} onClose={() => setPickerOpen(false)} title={t('employee_tasks.pick_employee', 'Choose an employee')}>
          <div className="flex h-[60dvh] flex-col">{employeeList}</div>
        </Dialog>
      ) : null}

      <CardDetailModal
        card={openCard}
        open={openCard !== null}
        onClose={() => setOpenCard(null)}
        onEdit={() => {}}
        onDelete={() => {}}
        boardName={openCard?.board_name}
        projectName={openCard?.project_name}
        canEdit={false}
        canDelete={false}
      />
    </div>
  )
}
