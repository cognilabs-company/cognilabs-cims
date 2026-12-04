import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useLocale } from '../../../app/hooks/useLocale'
import { cn } from '../../../shared/lib/cn'
import { SelectField } from '../../../shared/ui/select-field'
import { PAGE_SIZES } from '../lib/filters'

/** Server pagination: "31–60 of 120", page numbers and the page size. */
export function Pager({ page, totalPages, totalCount, pageSize, onPage, onPageSize }: {
  page: number
  totalPages: number
  totalCount: number
  pageSize: number
  onPage: (page: number) => void
  onPageSize: (size: number) => void
}) {
  const { t } = useLocale()
  const first = totalCount ? (page - 1) * pageSize + 1 : 0
  const last = Math.min(totalCount, page * pageSize)
  // 1 … 4 5 [6] 7 8 … 20
  const pages = [...new Set([1, page - 2, page - 1, page, page + 1, page + 2, totalPages])].filter((value) => value >= 1 && value <= totalPages).sort((a, b) => a - b)
  const button = 'grid h-8 min-w-8 place-items-center rounded-[10px] px-2 text-[12.5px] font-semibold tabular-nums transition-colors disabled:opacity-40'

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] px-3 py-2.5 sm:px-4">
      <span className="text-[12px] text-[var(--muted)] tabular-nums">{t('employee_tasks.range', '{{from}}–{{to}} of {{total}}', { from: first, to: last, total: totalCount })}</span>
      <div className="flex items-center gap-1">
        <button type="button" onClick={() => onPage(page - 1)} disabled={page <= 1} aria-label={t('employee_tasks.prev_page', 'Previous page')} className={cn(button, 'text-[var(--muted-strong)] hover:bg-[var(--input-surface)]')}>
          <ChevronLeft size={15} />
        </button>
        {pages.map((value, index) => (
          <span key={value} className="flex items-center">
            {index > 0 && value - pages[index - 1] > 1 ? <span className="px-1 text-[12px] text-[var(--muted)]">…</span> : null}
            <button
              type="button"
              onClick={() => onPage(value)}
              aria-current={value === page ? 'page' : undefined}
              className={cn(button, value === page ? 'bg-[var(--primary)] text-white' : 'text-[var(--muted-strong)] hover:bg-[var(--input-surface)]')}
            >
              {value}
            </button>
          </span>
        ))}
        <button type="button" onClick={() => onPage(page + 1)} disabled={page >= totalPages} aria-label={t('employee_tasks.next_page', 'Next page')} className={cn(button, 'text-[var(--muted-strong)] hover:bg-[var(--input-surface)]')}>
          <ChevronRight size={15} />
        </button>
      </div>
      <SelectField
        size="sm"
        className="w-[120px]"
        value={String(pageSize)}
        onValueChange={(value) => onPageSize(Number(value))}
        options={PAGE_SIZES.map((size) => ({ value: String(size), label: t('employee_tasks.per_page', '{{count}} / page', { count: size }) }))}
        aria-label={t('employee_tasks.page_size', 'Page size')}
      />
    </div>
  )
}
