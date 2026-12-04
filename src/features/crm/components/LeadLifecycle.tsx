import { Banknote, CircleX, UserRound } from 'lucide-react'
import { useLocale } from '../../../app/hooks/useLocale'
import type { CustomerSummary } from '../../../shared/api/types'
import { cn } from '../../../shared/lib/cn'
import { dealAmountOf, formatDealAmount } from '../lib/leadData'
import { formatTashkentDateTime, parseApiInstant } from '../lib/tashkentTime'

/* Lead lifecycle fields shared by Main CRM and Outbound CRM cards: rejection reason / actor / time and the deal amount. */

/** "Rejected by Saidumar Shamsuddin · 2026 12 02 15:00" — the actor only when the backend knows it; nothing when neither is known. */
export function RejectionByline({ customer, className }: { customer: CustomerSummary; className?: string }) {
  const { t } = useLocale()
  const name = customer.rejected_by_name?.trim() || null
  const at = Number.isFinite(parseApiInstant(customer.rejected_at)) ? formatTashkentDateTime(customer.rejected_at) : null
  if (!name && !at) return null
  return (
    <p className={cn('flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-[var(--muted)]', className)}>
      {name ? (
        <span className="inline-flex min-w-0 items-center gap-1">
          <UserRound size={11} className="shrink-0" />
          <span className="truncate">{t('customers.lifecycle.rejected_by', 'Rejected by {{name}}', { name })}</span>
        </span>
      ) : null}
      {at ? <span className="tabular-nums" title={t('customers.lifecycle.tashkent_time', 'Tashkent time')}>{name ? at : t('customers.lifecycle.rejected_at', 'Rejected {{at}}', { at })}</span> : null}
    </p>
  )
}

/** Why the lead was rejected, who did it and when (quick view card). */
export function RejectionPanel({ customer }: { customer: CustomerSummary }) {
  const { t } = useLocale()
  return (
    <section className="rounded-[14px] border border-[color-mix(in_srgb,var(--danger)_25%,transparent)] bg-[color-mix(in_srgb,var(--danger-dim)_60%,transparent)] px-3.5 py-3">
      <p className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.06em] text-[var(--danger-text)] uppercase">
        <CircleX size={13} /> {t('customers.reject.reason_title', 'Rejection reason')}
      </p>
      <p className={cn('mt-1.5 text-[13px] leading-[1.55] whitespace-pre-wrap', customer.rejection_reason ? 'text-[var(--foreground)]' : 'text-[var(--muted)] italic')}>
        {customer.rejection_reason || t('customers.reject.no_reason', 'No reason was written (rejected before reasons became required).')}
      </p>
      <RejectionByline customer={customer} className="mt-1.5" />
    </section>
  )
}

/** The won deal amount, e.g. "2 500 000 so'm"; renders nothing when the lead has no amount. */
export function DealAmountRow({ value }: { value: CustomerSummary['deal_amount'] }) {
  const { t } = useLocale()
  const amount = dealAmountOf(value)
  if (amount === null) return null
  return (
    <section className="flex items-center gap-2.5 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5">
      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-[9px] bg-[var(--success-dim)] text-[var(--success-text)]"><Banknote size={16} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] text-[var(--muted)]">{t('customers.lifecycle.deal_amount', 'Deal amount')}</span>
        <span className="block truncate text-[14px] font-semibold text-[var(--foreground)] tabular-nums">
          {t('customers.lifecycle.amount_value', "{{amount}} so'm", { amount: formatDealAmount(amount) })}
        </span>
      </span>
    </section>
  )
}
