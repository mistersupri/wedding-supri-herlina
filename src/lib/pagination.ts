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
