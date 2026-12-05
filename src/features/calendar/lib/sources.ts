import { calendarService, type CalendarApiEvent, type CalendarTaskScope } from '../../../shared/api/services/calendar.service'
import { crmService } from '../../../shared/api/services/crm.service'
import { getCustomerDisplayName } from '../../../shared/lib/customer-display'
import { telephonyService } from '../../../shared/api/services/telephony.service'
import { statusLabel } from '../../telephony/components/telephonyFormat'
import { updateTrackingService } from '../../../shared/api/services/updateTracking.service'
import { dayOf } from './dates'
import { KIND_COLORS, type CalEvent } from './types'

/** Manual events, CRM recalls / meetings and task deadlines from the backend calendar, in a day range. */
export async function loadCalendarEvents(params: {
  dateFrom: string
  dateTo: string
  userId: number | null
  search: string
  taskScope: CalendarTaskScope | null
  projectId: number | null
}) {
  const { items, taskFilters } = await calendarService.events(params)
  return { events: items.map(apiToEvent), taskFilters }
}

export function apiToEvent(item: CalendarApiEvent): CalEvent {
  const kind = item.source === 'task' ? 'task' : item.source === 'crm' ? (item.eventType === 'meeting' ? 'meeting' : 'recall') : 'manual'
  const base: CalEvent = {
    id: `${kind}:${item.occurrenceId ?? `${item.id}:${item.startAt}`}`,
    kind,
    title: item.title,
    start: item.allDay ? dayOf(item.startAt) : item.startAt,
    end: item.allDay ? null : item.endAt,
    allDay: item.allDay,
    color: KIND_COLORS[kind],
    note: item.description,
    createdById: item.createdById,
    createdByName: item.createdByName,
  }
  if (kind === 'task') {
    // Not a calendar event: no baseId, so it can never be edited or deleted from here.
    const task = item.task
    return {
      ...base,
      taskId: task?.taskId,
      projectId: task?.projectId ?? undefined,
      projectName: task?.projectName ?? undefined,
      boardId: task?.boardId ?? undefined,
      boardName: task?.boardName ?? undefined,
      columnName: task?.columnName ?? undefined,
      priority: task?.priority ?? null,
      assigneeIds: task?.assigneeIds ?? [],
      assigneeNames: task?.assigneeNames ?? [],
    }
  }
  return {
    ...base,
    customerId: item.customerId ?? undefined,
    status: item.status,
    phone: item.phone,
    assignedName: item.assignedName,
    baseId: item.id,
    recurrence: item.recurrence,
    recurrenceUntil: item.recurrenceUntil,
    reminder: item.reminderEnabled,
    participantIds: item.participantIds,
    participantNames: item.participantNames,
  }
}

/** Holidays and short working days in a date range (YYYY-MM-DD). */
export async function loadDayTypes(startDate: string, endDate: string, userId: number | null): Promise<CalEvent[]> {
  const items = await updateTrackingService.workdayOverrides({ startDate, endDate })
  return (Array.isArray(items) ? items : [])
    // Company-wide days, and personal ones only for the person they are for.
    .filter((item) => !item.member_id || item.member_id === userId || item.target_type === 'all')
    .map((item) => {
      const kind = item.day_type === 'holiday' ? 'holiday' as const : 'short_day' as const
      return {
        id: `${kind}:${item.id}`,
        kind,
        title: item.title,
        start: item.special_date.slice(0, 10),
        end: null,
        allDay: true,
        color: KIND_COLORS[kind],
        note: item.note ?? null,
        hours: item.workday_hours ?? null,
        member: item.member_name ?? null,
      }
    })
}

let customerNames: Promise<Map<number, string>> | null = null

/** CRM customer id → readable name (loaded once per visit; the calendar API may send names encrypted). */
export function loadCustomerNames() {
  if (!customerNames) {
    customerNames = crmService.dashboardWithAllCustomers()
      .then((dashboard) => new Map((dashboard.customers ?? []).map((customer) => [customer.id, getCustomerDisplayName(customer, '')])))
      .catch(() => {
        customerNames = null
        return new Map<number, string>()
      })
  }
  return customerNames
}

/** Telephony calls (incoming / outgoing) in a day range, newest pages first (at most ~1000). */
export async function loadCalls(dateFrom: string, dateTo: string): Promise<CalEvent[]> {
  const out: CalEvent[] = []
  // The server caps page_size at 100 (422 above that), so 10 pages ≈ the old 5×200.
  for (let page = 1; page <= 10; page += 1) {
    const response = await telephonyService.calls({ page, page_size: 100, date_from: dateFrom, date_to: dateTo })
    for (const call of response.items ?? []) {
      if (!call.started_at || Number.isNaN(new Date(call.started_at).getTime())) continue
      const talk = Number(call.talk_seconds) || 0
      out.push({
        id: `call:${call.id}`,
        kind: 'call',
        title: call.customer_name?.trim() || call.phone_number,
        start: call.started_at,
        end: talk > 0 ? new Date(new Date(call.started_at).getTime() + talk * 1000).toISOString() : null,
        allDay: false,
        color: KIND_COLORS.call,
        customerId: call.customer_id ?? undefined,
        phone: call.phone_number,
        status: statusLabel(call.status),
        assignedName: call.user_name,
        direction: call.direction,
        talkSeconds: talk,
      })
    }
    if (page >= (response.pages || 1)) break
  }
  return out
}

