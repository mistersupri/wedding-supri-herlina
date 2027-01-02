import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cmsApi } from '../../../lib/api.js';
import { queryKeys } from '../../../lib/queryKeys.js';

/** The couple's own categories (renamed, added, deleted in "Kelola kategori"); the stock five only until the list has loaded. */
export const STOCK_CATEGORIES = ['Keluarga', 'Sahabat', 'VIP', 'Rekan Kerja', 'Umum'];

export function useCategoryNames(extra: string[] = []) {
  const { data } = useQuery({ queryKey: queryKeys.cms.categories, queryFn: cmsApi.categories.list, staleTime: 30_000 });
  return useMemo(() => {
    const names = data ? data.map((c) => c.name) : STOCK_CATEGORIES;
    const seen = new Set(names.map((n) => n.toLowerCase()));
    const more = extra.filter((n) => n && !seen.has(n.toLowerCase()));
    return [...names, ...more].sort((a, b) => a.localeCompare(b, 'id'));
  }, [data, extra]);
}
