import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/** Page numbers to show: always the first and last, the current page with one neighbour each side, "…" for gaps. */
export function pageItems(page: number, pages: number): (number | 'gap-l' | 'gap-r')[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const items: (number | 'gap-l' | 'gap-r')[] = [1];
  const from = Math.max(2, Math.min(page - 1, pages - 4));
  const to = Math.min(pages - 1, Math.max(page + 1, 5));
  if (from > 2) items.push('gap-l');
  for (let n = from; n <= to; n++) items.push(n);
  if (to < pages - 1) items.push('gap-r');
  items.push(pages);
  return items;
}

const CELL = 'inline-flex h-10 min-w-10 items-center justify-center rounded-full px-2 text-sm font-semibold transition-colors';

/** Numbered pagination: previous and next arrows around the page numbers, the current page filled. */
export const Pagination: React.FC<{ page: number; pages: number; onPage: (page: number) => void; label?: string }> = ({ page, pages, onPage, label = 'Halaman' }) => {
  if (pages <= 1) return null;
  return (
    <nav aria-label={label}>
      <ul className="flex items-center gap-1">
        <li>
          <button type="button" aria-label="Halaman sebelumnya" disabled={page <= 1} onClick={() => onPage(page - 1)} className={`${CELL} text-ink hover:bg-paper-2 disabled:opacity-35 disabled:hover:bg-transparent`}>
            <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        </li>
        {pageItems(page, pages).map((item) => (
          <li key={item}>
            {typeof item === 'number' ? (
              <button
                type="button"
                aria-label={`Halaman ${item}`}
                aria-current={item === page ? 'page' : undefined}
                onClick={() => onPage(item)}
                className={`${CELL} ${item === page ? 'bg-ink text-card' : 'text-ink hover:bg-paper-2'}`}
              >
                {item}
              </button>
            ) : (
              <span className={`${CELL} text-ink-soft`} aria-hidden="true">
                …
              </span>
            )}
          </li>
        ))}
        <li>
          <button type="button" aria-label="Halaman berikutnya" disabled={page >= pages} onClick={() => onPage(page + 1)} className={`${CELL} text-ink hover:bg-paper-2 disabled:opacity-35 disabled:hover:bg-transparent`}>
            <ChevronRight className="h-5 w-5" aria-hidden="true" />
          </button>
        </li>
      </ul>
    </nav>
  );
};
