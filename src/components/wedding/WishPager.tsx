import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { pageItems } from '../../lib/pagination.js';
import './wishPager.css';

export interface WishPagerColors {
  /** Numbers and arrows. */
  fg: string;
  /** The current page: its fill and the colour of its number. */
  activeBg: string;
  activeFg: string;
  font?: string;
}

/** Numbered pages under a list of guest wishes, coloured by the template that shows it. */
export const WishPager: React.FC<{ page: number; pages: number; onPage: (page: number) => void; colors: WishPagerColors }> = ({ page, pages, onPage, colors }) => {
  if (pages <= 1) return null;
  const style = { '--wp-fg': colors.fg, '--wp-on-bg': colors.activeBg, '--wp-on-fg': colors.activeFg, '--wp-font': colors.font ?? 'inherit' } as React.CSSProperties;
  return (
    <nav className="wp-pager" aria-label="Halaman ucapan" style={style}>
      <button type="button" aria-label="Halaman sebelumnya" disabled={page <= 1} onClick={() => onPage(page - 1)}>
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      {pageItems(page, pages).map((it) =>
        typeof it === 'number' ? (
          <button key={it} type="button" aria-label={`Halaman ${it}`} aria-current={it === page ? 'page' : undefined} className={it === page ? 'is-on' : ''} onClick={() => onPage(it)}>
            {it}
          </button>
        ) : (
          <span key={it} aria-hidden="true">
            …
          </span>
        ),
      )}
      <button type="button" aria-label="Halaman berikutnya" disabled={page >= pages} onClick={() => onPage(page + 1)}>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </nav>
  );
};
