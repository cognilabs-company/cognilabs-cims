import { request } from '../http'
import { cardListItemFromApi, type UserOpenCardRecord } from './projects.service'

/* /employee-tasks — one employee's tasks across every project and board (RBAC module "employee_tasks"). */

export type EmployeeTaskSort = 'smart' | 'due_asc' | 'due_desc' | 'updated_desc' | 'created_desc' | 'priority'
export type EmployeeTaskPriority = 'low' | 'medium' | 'high'

export type EmployeeTaskUser = {
  id: number
  name: string
  surname: string
  email: string
  profileImage: string | null
  roleName: string | null
  isActive: boolean
  projectCount: number
  totalCount: number
  openCount: number
  doneCount: number
  overdueCount: number
}

export type EmployeeTaskProject = { id: number; name: string; taskCount: number; openCount: number; doneCount: number }
export type EmployeeTaskBoard = { id: number; projectId: number; name: string; taskCount: number }

export type EmployeeTaskSummary = {
  total: number
  open: number
  done: number
  overdue: number
  dueToday: number
  withoutDeadline: number
  /** Status name → count (status filters are ignored here, so the tabs keep useful counts). */
  statusCounts: Array<[string, number]>
  priorityCounts: Record<string, number>
}

export type EmployeeTaskOverview = {
  employee: { id: number; name: string; surname: string; email: string } | null
  canViewAll: boolean
  projects: EmployeeTaskProject[]
  boards: EmployeeTaskBoard[]
  summary: EmployeeTaskSummary
  cards: UserOpenCardRecord[]
  page: number
  pageSize: number
  totalCount: number
  totalPages: number
}

export type EmployeeTaskQuery = {
  employeeId?: number | null
  projectIds?: number[]
  boardIds?: number[]
  statusNames?: string[]
  priorities?: string[]
  deadlineFrom?: string
  deadlineTo?: string
  overdueOnly?: boolean
  search?: string
  sortBy?: EmployeeTaskSort
  page?: number
  pageSize?: number
}

type Raw = Record<string, unknown>
const isRecord = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value)
const num = (value: unknown, fallback = 0) => (typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : fallback)
const str = (value: unknown) => (typeof value === 'string' ? value : '')
const list = (value: unknown) => (Array.isArray(value) ? value : [])

function normalizeUser(raw: unknown): EmployeeTaskUser {
  const data = isRecord(raw) ? raw : {}
  return {
    id: num(data.id),
    name: str(data.name),
    surname: str(data.surname),
    email: str(data.email),
    profileImage: typeof data.profile_image === 'string' && data.profile_image ? data.profile_image : null,
    roleName: typeof data.role_name === 'string' && data.role_name ? data.role_name : null,
    isActive: data.is_active !== false,
    projectCount: num(data.project_count),
    totalCount: num(data.total_count),
    openCount: num(data.open_count),
    doneCount: num(data.done_count),
    overdueCount: num(data.overdue_count),
  }
}

function countsOf(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {}
  return Object.fromEntries(Object.entries(value).map(([key, count]) => [key, num(count)]))
}

function normalizeSummary(raw: unknown): EmployeeTaskSummary {
  const data = isRecord(raw) ? raw : {}
  return {
    total: num(data.total_count),
    open: num(data.open_count),
    done: num(data.done_count),
    overdue: num(data.overdue_count),
    dueToday: num(data.due_today_count),
    withoutDeadline: num(data.without_deadline_count),
    // The backend's order is the board's status order.
    statusCounts: Object.entries(countsOf(data.status_counts)),
    priorityCounts: countsOf(data.priority_counts),
  }
}

function normalizeOverview(raw: unknown): EmployeeTaskOverview {
  const data = isRecord(raw) ? raw : {}
  const employee = isRecord(data.employee) ? data.employee : null
  return {
    employee: employee ? { id: num(employee.id), name: str(employee.name), surname: str(employee.surname), email: str(employee.email) } : null,
    canViewAll: data.can_view_all === true,
    projects: list(data.projects).filter(isRecord).map((item) => ({
      id: num(item.id), name: str(item.name) || `#${num(item.id)}`, taskCount: num(item.task_count), openCount: num(item.open_count), doneCount: num(item.done_count),
    })),
    boards: list(data.boards).filter(isRecord).map((item) => ({
      id: num(item.id), projectId: num(item.project_id), name: str(item.name) || `#${num(item.id)}`, taskCount: num(item.task_count),
    })),
    summary: normalizeSummary(data.summary),
    cards: list(data.cards).map(cardListItemFromApi),
    page: Math.max(1, num(data.page, 1)),
    pageSize: Math.max(1, num(data.page_size, 30)),
    totalCount: num(data.total_count),
    totalPages: Math.max(1, num(data.total_pages, 1)),
  }
}

export const employeeTasksService = {
  /** Only with employee_tasks.view (GET /rbac/me → effective_permissions). */
  async employees(params: { search?: string; includeInactive?: boolean } = {}) {
    const data = await request<unknown>({
      path: '/employee-tasks/employees',
      query: { search: params.search?.trim() || undefined, include_inactive: params.includeInactive ? true : undefined },
    })
    const root = isRecord(data) ? data : {}
    const employees = list(root.employees ?? (Array.isArray(data) ? data : [])).map(normalizeUser).filter((user) => user.id > 0)
    return { employees, totalCount: num(root.total_count, employees.length) }
  },

  /** Without employeeId the backend answers for the signed-in user. */
  async overview(query: EmployeeTaskQuery) {
    const data = await request<unknown>({
      path: '/employee-tasks',
      query: {
        employee_id: query.employeeId ?? undefined,
        project_ids: query.projectIds ?? [],
        board_ids: query.boardIds ?? [],
        status_names: query.statusNames ?? [],
        priorities: query.priorities ?? [],
        deadline_from: query.deadlineFrom || undefined,
        deadline_to: query.deadlineTo || undefined,
        overdue_only: query.overdueOnly ? true : undefined,
        search: query.search?.trim() || undefined,
        sort_by: query.sortBy ?? 'smart',
        page: query.page ?? 1,
        page_size: query.pageSize ?? 30,
      },
    })
    return normalizeOverview(data)
  },
}
