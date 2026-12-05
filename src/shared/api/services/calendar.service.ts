import { request } from '../http'

/* ──────────────────────────────────────────────────────────────
   Unified calendar — /calendar (PLATFORM_FEATURES_FRONTEND.md).
   Date-times always carry an offset; the app shows them in Asia/Tashkent.
   Responses are not typed in the OpenAPI schema, so readers are defensive.
   ────────────────────────────────────────────────────────────── */

export type CalendarSource = 'all' | 'manual' | 'crm' | 'task'
export type CalendarEventType = 'all' | 'manual' | 'recall' | 'meeting' | 'task'
/** Whose task deadlines: assigned to me, created by me, or all (CEO only). */
export type CalendarTaskScope = 'assigned' | 'created' | 'all'
export const CALENDAR_TASK_SCOPES: CalendarTaskScope[] = ['assigned', 'created', 'all']
export type CalendarRecurrence = 'none' | 'daily' | 'weekly' | 'monthly'

export type CalendarUser = { id: number; name: string; detail: string | null }

/** A project card with a deadline, still in "To Do" (CIMS_CALENDAR_TASKS_FRONTEND.md). */
export type CalendarTaskInfo = {
  taskId: number
  priority: string | null
  columnName: string | null
  boardId: number | null
  boardName: string | null
  projectId: number | null
  projectName: string | null
  assigneeIds: number[]
  assigneeNames: string[]
  assignedToMe: boolean
  createdByMe: boolean
}

export type CalendarTaskFilters = {
  scope: CalendarTaskScope
  defaultScope: CalendarTaskScope
  canViewAll: boolean
  availableScopes: CalendarTaskScope[]
  projects: Array<{ id: number; name: string; taskCount: number }>
}

export type CalendarApiEvent = {
  id: string
  occurrenceId: string | null
  source: 'manual' | 'crm' | 'task'
  eventType: 'manual' | 'recall' | 'meeting' | 'task'
  title: string
  description: string | null
  startAt: string
  endAt: string | null
  allDay: boolean
  reminderEnabled: boolean
  recurrence: CalendarRecurrence
  recurrenceUntil: string | null
  participantIds: number[]
  participantNames: string[]
  createdById: number | null
  createdByName: string | null
  customerId: number | null
  phone: string | null
  status: string | null
  assignedName: string | null
  /** Only for task deadlines. */
  task: CalendarTaskInfo | null
}

export type CalendarSettings = {
  crm_recall_reminders_enabled: boolean
  crm_meeting_reminders_enabled: boolean
  reminder_minutes: number
}

export type CalendarEventPayload = {
  title: string
  description: string | null
  start_at: string
  end_at: string | null
  all_day: boolean
  reminder_enabled: boolean
  recurrence: CalendarRecurrence
  recurrence_until: string | null
  participant_ids: number[]
}

type Dict = Record<string, unknown>

const asDict = (value: unknown): Dict => (value && typeof value === 'object' ? (value as Dict) : {})
const str = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null)
const num = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && value.trim() && Number.isFinite(Number(value)) ? Number(value) : null)

function listOf(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw
  const data = asDict(raw)
  for (const key of ['items', 'events', 'users', 'results', 'data']) if (Array.isArray(data[key])) return data[key] as unknown[]
  return []
}

/** "Name Surname" from whatever shape a user object has. */
export function personName(raw: unknown): string | null {
  if (typeof raw === 'string') return raw.trim() || null
  const user = asDict(raw)
  const full = str(user.full_name) ?? str(user.display_name)
  if (full) return full
  const joined = [str(user.name) ?? str(user.first_name), str(user.surname) ?? str(user.last_name)].filter(Boolean).join(' ')
  return joined || str(user.username) || str(user.email)
}

function normalizeUser(raw: unknown): CalendarUser | null {
  const user = asDict(raw)
  const id = num(user.id ?? user.user_id)
  if (id === null) return null
  return { id, name: personName(user) ?? `#${id}`, detail: str(user.job_title) ?? str(user.role_name) ?? str(user.role) }
}

const ids = (raw: unknown) => (Array.isArray(raw) ? raw.map(num).filter((value): value is number => value !== null) : [])
const isScope = (value: unknown): value is CalendarTaskScope => value === 'assigned' || value === 'created' || value === 'all'

function normalizeTask(item: Dict): CalendarTaskInfo | null {
  const taskId = num(item.task_id) ?? num(String(item.id ?? '').replace(/^task-/, ''))
  if (taskId === null) return null
  const assignees = Array.isArray(item.assignees) ? item.assignees : []
  const assigneeIds = ids(item.assignee_ids)
  return {
    taskId,
    priority: str(item.priority),
    columnName: str(item.column_name),
    boardId: num(item.board_id),
    boardName: str(item.board_name),
    projectId: num(item.project_id),
    projectName: str(item.project_name),
    assigneeIds: assigneeIds.length ? assigneeIds : ids(assignees.map((entry) => asDict(entry).id)),
    assigneeNames: assignees.map(personName).filter((value): value is string => Boolean(value)),
    assignedToMe: item.is_assigned_to_me === true,
    createdByMe: item.is_created_by_me === true,
  }
}

function normalizeTaskFilters(raw: unknown): CalendarTaskFilters | null {
  const data = asDict(raw)
  if (!Object.keys(data).length) return null
  const available = Array.isArray(data.available_scopes) ? data.available_scopes.filter(isScope) : []
  const canViewAll = data.can_view_all === true
  const scope = isScope(data.scope) ? data.scope : isScope(data.default_scope) ? data.default_scope : 'assigned'
  return {
    scope,
    defaultScope: isScope(data.default_scope) ? data.default_scope : scope,
    canViewAll,
    // "all" only for people who may see everything, whatever the list says.
    availableScopes: (available.length ? available : ['assigned', 'created'] as CalendarTaskScope[]).filter((value) => value !== 'all' || canViewAll),
    projects: (Array.isArray(data.projects) ? data.projects : [])
      .map((entry) => {
        const project = asDict(entry)
        const id = num(project.id ?? project.project_id)
        return id === null ? null : { id, name: str(project.name) ?? str(project.project_name) ?? `#${id}`, taskCount: num(project.task_count) ?? 0 }
      })
      .filter((project): project is { id: number; name: string; taskCount: number } => project !== null),
  }
}

function normalizeEvent(raw: unknown): CalendarApiEvent | null {
  const item = asDict(raw)
  const start = str(item.start_at)
  if (item.id === undefined || item.id === null || !start) return null
  const source = item.source === 'crm' ? 'crm' : item.source === 'task' || item.event_type === 'task' ? 'task' : 'manual'
  const type = source === 'task' ? 'task' : item.event_type === 'meeting' ? 'meeting' : item.event_type === 'recall' ? 'recall' : source === 'crm' ? 'recall' : 'manual'
  const recurrence = item.recurrence === 'daily' || item.recurrence === 'weekly' || item.recurrence === 'monthly' ? item.recurrence : 'none'
  const participants = Array.isArray(item.participants) ? item.participants : []
  const participantIds = Array.isArray(item.participant_ids)
    ? (item.participant_ids as unknown[]).map(num).filter((value): value is number => value !== null)
    : participants.map((entry) => num(asDict(entry).id ?? asDict(entry).user_id)).filter((value): value is number => value !== null)
  const assigned = item.assigned_user ?? item.assigned_to ?? item.assignee ?? item.user
  const creator = item.created_by_user ?? item.creator ?? item.owner
  return {
    id: String(item.id),
    occurrenceId: str(item.occurrence_id) ?? (num(item.occurrence_id) !== null ? String(item.occurrence_id) : null),
    source,
    eventType: type,
    // A readable customer name wins over a title that came encrypted.
    title: (() => {
      const title = str(item.title)
      const customer = str(item.customer_name) ?? str(item.customer_full_name) ?? personName(item.customer)
      const encrypted = (value: string | null) => Boolean(value && /gAAAAA[A-Za-z0-9_\-=]{16,}/.test(value))
      if (title && !encrypted(title)) return title
      return (customer && !encrypted(customer) ? customer : null) ?? title ?? '—'
    })(),
    description: str(item.description) ?? str(item.note),
    startAt: start,
    endAt: str(item.end_at),
    allDay: Boolean(item.all_day),
    reminderEnabled: Boolean(item.reminder_enabled),
    recurrence,
    recurrenceUntil: str(item.recurrence_until),
    participantIds,
    participantNames: participants.map(personName).filter((value): value is string => Boolean(value)),
    createdById: num(item.created_by ?? item.created_by_id ?? asDict(creator).id),
    createdByName: personName(creator) ?? str(item.created_by_name) ?? str(item.creator_name),
    customerId: num(item.customer_id),
    phone: str(item.phone_number),
    status: str(item.status_label) ?? str(item.status),
    assignedName: personName(assigned) ?? str(item.assigned_user_name) ?? str(item.assigned_to_name),
    task: source === 'task' ? normalizeTask(item) : null,
  }
}

function normalizeSettings(raw: unknown): CalendarSettings {
  const data = asDict(raw)
  return {
    crm_recall_reminders_enabled: data.crm_recall_reminders_enabled !== false,
    crm_meeting_reminders_enabled: data.crm_meeting_reminders_enabled !== false,
    reminder_minutes: num(data.reminder_minutes) ?? 5,
  }
}

const eventPath = (id: string) => `/calendar/events/${encodeURIComponent(id)}`

export const calendarService = {
  async users() {
    return listOf(await request<unknown>({ path: '/calendar/users' })).map(normalizeUser).filter((user): user is CalendarUser => user !== null)
  },

  async settings() {
    return normalizeSettings(await request<unknown>({ path: '/calendar/settings' }))
  },

  async updateSettings(patch: Partial<CalendarSettings>) {
    return normalizeSettings(await request<unknown>({ path: '/calendar/settings', method: 'PATCH', body: patch }))
  },

  /**
   * Manual, CRM and task-deadline items between two days (YYYY-MM-DD, inclusive), plus the task filter
   * state the server applied. `taskScope` / `projectId` narrow only the task items.
   */
  async events(params: {
    dateFrom: string
    dateTo: string
    source?: CalendarSource
    eventType?: CalendarEventType
    userId?: number | null
    search?: string
    taskScope?: CalendarTaskScope | null
    projectId?: number | null
  }) {
    const raw = await request<unknown>({
      path: '/calendar/events',
      query: {
        date_from: params.dateFrom,
        date_to: params.dateTo,
        source: params.source ?? 'all',
        event_type: params.eventType ?? 'all',
        user_id: params.userId ?? undefined,
        search: params.search?.trim().slice(0, 255) || undefined,
        task_scope: params.taskScope ?? undefined,
        project_id: params.projectId ?? undefined,
      },
    })
    return {
      items: listOf(raw).map(normalizeEvent).filter((event): event is CalendarApiEvent => event !== null),
      taskFilters: normalizeTaskFilters(asDict(raw).task_filters),
    }
  },

  /** Effective task scope, the scopes this user may pick and the projects they can see. */
  async taskFilters(scope?: CalendarTaskScope | null) {
    const raw = await request<unknown>({ path: '/calendar/task-filters', query: { task_scope: scope ?? undefined } })
    return normalizeTaskFilters(asDict(raw).task_filters ?? raw)
  },

  async event(id: string) {
    return normalizeEvent(await request<unknown>({ path: eventPath(id) }))
  },

  async create(payload: CalendarEventPayload) {
    return normalizeEvent(await request<unknown>({ path: '/calendar/events', method: 'POST', body: payload }))
  },

  /** Recurring items: always the base id (never an occurrence id). */
  async update(id: string, patch: Partial<CalendarEventPayload>) {
    return normalizeEvent(await request<unknown>({ path: eventPath(id), method: 'PATCH', body: patch }))
  },

  remove(id: string) {
    return request<void>({ path: eventPath(id), method: 'DELETE' })
  },
}
