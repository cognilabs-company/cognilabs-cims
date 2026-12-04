import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { EmployeeTaskPriority, EmployeeTaskQuery, EmployeeTaskSort } from '../../../shared/api/services/employeeTasks.service'

/* The page's filters live in the URL, so a refresh or a shared link opens the same view. */

export type TaskFilters = {
  employeeId: number | null
  projectIds: number[]
  boardIds: number[]
  statusNames: string[]
  priorities: EmployeeTaskPriority[]
  deadlineFrom: string
  deadlineTo: string
  overdueOnly: boolean
  search: string
  sortBy: EmployeeTaskSort
  page: number
  pageSize: number
}

export const SORTS: EmployeeTaskSort[] = ['smart', 'due_asc', 'due_desc', 'updated_desc', 'created_desc', 'priority']
export const PRIORITIES: EmployeeTaskPriority[] = ['high', 'medium', 'low']
export const PAGE_SIZES = [30, 50, 100]

const DATE = /^\d{4}-\d{2}-\d{2}$/
const ids = (values: string[]) => [...new Set(values.map(Number).filter((value) => Number.isInteger(value) && value > 0))]

export function parseFilters(params: URLSearchParams): TaskFilters {
  const employee = Number(params.get('employee'))
  const sort = params.get('sort') as EmployeeTaskSort | null
  const size = Number(params.get('size'))
  const page = Number(params.get('page'))
  const from = params.get('from') ?? ''
  const to = params.get('to') ?? ''
  return {
    employeeId: Number.isInteger(employee) && employee > 0 ? employee : null,
    projectIds: ids(params.getAll('project')),
    boardIds: ids(params.getAll('board')),
    statusNames: [...new Set(params.getAll('status').map((value) => value.trim()).filter(Boolean))],
    priorities: [...new Set(params.getAll('priority'))].filter((value): value is EmployeeTaskPriority => (PRIORITIES as string[]).includes(value)),
    deadlineFrom: DATE.test(from) ? from : '',
    deadlineTo: DATE.test(to) ? to : '',
    overdueOnly: params.get('overdue') === '1',
    search: (params.get('q') ?? '').slice(0, 300),
    sortBy: sort && SORTS.includes(sort) ? sort : 'smart',
    page: Number.isInteger(page) && page > 1 ? page : 1,
    pageSize: PAGE_SIZES.includes(size) ? size : 30,
  }
}

export function serializeFilters(filters: TaskFilters) {
  const params = new URLSearchParams()
  if (filters.employeeId) params.set('employee', String(filters.employeeId))
  filters.projectIds.forEach((id) => params.append('project', String(id)))
  filters.boardIds.forEach((id) => params.append('board', String(id)))
  filters.statusNames.forEach((name) => params.append('status', name))
  filters.priorities.forEach((priority) => params.append('priority', priority))
  if (filters.deadlineFrom) params.set('from', filters.deadlineFrom)
  if (filters.deadlineTo) params.set('to', filters.deadlineTo)
  if (filters.overdueOnly) params.set('overdue', '1')
  if (filters.search.trim()) params.set('q', filters.search.trim())
  if (filters.sortBy !== 'smart') params.set('sort', filters.sortBy)
  if (filters.page > 1) params.set('page', String(filters.page))
  if (filters.pageSize !== 30) params.set('size', String(filters.pageSize))
  return params
}

/** How many narrowing filters are on (search, sort and paging excluded). */
export function activeFilterCount(filters: TaskFilters) {
  return filters.projectIds.length + filters.boardIds.length + filters.statusNames.length + filters.priorities.length
    + (filters.deadlineFrom ? 1 : 0) + (filters.deadlineTo ? 1 : 0) + (filters.overdueOnly ? 1 : 0)
}

export function toQuery(filters: TaskFilters, employeeId: number | null): EmployeeTaskQuery {
  return { ...filters, employeeId }
}

export function useTaskFilters() {
  const [params, setParams] = useSearchParams()
  const filters = useMemo(() => parseFilters(params), [params])

  /** Any change except paging goes back to page 1. */
  const update = useCallback((patch: Partial<TaskFilters>) => {
    setParams((current) => {
      const next = { ...parseFilters(current), ...patch }
      if (!('page' in patch)) next.page = 1
      return serializeFilters(next)
    }, { replace: true })
  }, [setParams])

  /** Another employee: their projects and boards differ, so the narrowing filters start fresh. */
  const selectEmployee = useCallback((employeeId: number | null) => {
    setParams((current) => {
      const previous = parseFilters(current)
      return serializeFilters({ ...parseFilters(new URLSearchParams()), employeeId, sortBy: previous.sortBy, pageSize: previous.pageSize })
    }, { replace: false })
  }, [setParams])

  const clear = useCallback(() => {
    setParams((current) => {
      const previous = parseFilters(current)
      return serializeFilters({ ...parseFilters(new URLSearchParams()), employeeId: previous.employeeId, sortBy: previous.sortBy, pageSize: previous.pageSize })
    }, { replace: true })
  }, [setParams])

  return { filters, update, selectEmployee, clear }
}
