import { crmService } from '../../../shared/api/services/crm.service'
import { useAsyncData } from '../../../shared/hooks/useAsyncData'
import { looksLikeSalesSummary, normalizeSalesSummary, type PanelPeriod, type SalesPanelSummary } from './salesPanel'

/**
 * The sales panel's only data: GET /crm/dashboard/summary?period=N, fetched again whenever the period changes.
 * A failed request is reported as `failed` (the panel shows Retry) — nothing is rebuilt in the browser.
 */
export function useSalesPanel(period: PanelPeriod, enabled: boolean) {
  const query = useAsyncData(async () => {
    const raw = await crmService.dashboardSummary(period)
    if (!looksLikeSalesSummary(raw)) throw new Error('Unexpected /crm/dashboard/summary response')
    return { period, summary: normalizeSalesSummary(raw, period, Date.now()) }
  }, [period, enabled], { enabled })

  const data = query.data
  const summary: SalesPanelSummary | null = data?.summary ?? null
  return {
    summary,
    loading: enabled && (query.isLoading || query.isIdle),
    /** The shown numbers belong to another period while the new one loads. */
    stale: summary !== null && data?.period !== period,
    failed: query.isError,
    refetch: () => query.refetch().then(() => undefined, () => undefined),
  }
}
