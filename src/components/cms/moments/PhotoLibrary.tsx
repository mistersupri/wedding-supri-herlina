import React, { useMemo, useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Search } from 'lucide-react';
import { cmsApi } from '../../../lib/api.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { formatDateTime } from '../../../lib/format.js';
import { useDebounce } from '../../../hooks/useDebounce.js';
import { useToast } from '../Toast.js';
import { PhotoThumb } from '../../ui/PhotoThumb.js';
import { Button } from '../../ui/Button.js';
import { Input, Select } from '../../ui/Field.js';
import { ConfirmDialog } from '../../ui/Modal.js';
import { Pagination } from '../../ui/Pagination.js';
import { EmptyState, ErrorState, LoadingState } from '../../ui/StateView.js';
import { CommentsDialog } from './CommentsDialog.js';
import { lookById } from '../../../features/moments/film/looks.js';
import type { PhotoMoment } from '@shared/types';

type Status = 'ALL' | 'PENDING' | 'SHOWN' | 'PRIVATE';
type Kind = 'ALL' | 'SINGLE' | 'COLLAGE';
type Sort = 'NEWEST' | 'OLDEST' | 'REACTIONS' | 'NAME';

const STATUS_LABEL: Record<Status, string> = { ALL: 'Semua', PENDING: 'Menunggu dicek', SHOWN: 'Tayang', PRIVATE: 'Privat' };
const PAGE_SIZES = [12, 24, 48];

const reactionsOf = (m: PhotoMoment) => (m.reactions ? Object.values(m.reactions).reduce((a, b) => a + (Number(b) || 0), 0) : m.likesCount || 0);

/** The guests' photos: search, filter by status and kind, sort, and numbered pages. */
export const PhotoLibrary: React.FC<{ moments: PhotoMoment[]; loading: boolean; error: boolean; onRetry: () => void }> = ({ moments, loading, error, onRetry }) => {
  const client = useQueryClient();
  const notify = useToast();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<Status>('ALL');
  const [kind, setKind] = useState<Kind>('ALL');
  const [sort, setSort] = useState<Sort>('NEWEST');
  const [size, setSize] = useState(24);
  const [page, setPage] = useState(1);
  const [toDelete, setToDelete] = useState<PhotoMoment | null>(null);
  const [commentsOf, setCommentsOf] = useState<PhotoMoment | null>(null);
  const q = useDebounce(search, 250).trim().toLowerCase();

  const counts = useMemo(
    () => ({
      ALL: moments.length,
      PENDING: moments.filter((m) => m.approved === false).length,
      SHOWN: moments.filter((m) => m.approved !== false && !m.isPrivate).length,
      PRIVATE: moments.filter((m) => m.isPrivate).length,
    }),
    [moments],
  );

  const filtered = useMemo(() => {
    const list = moments.filter(
      (m) =>
        (status === 'ALL' || (status === 'PENDING' ? m.approved === false : status === 'PRIVATE' ? Boolean(m.isPrivate) : m.approved !== false && !m.isPrivate)) &&
        (kind === 'ALL' || (kind === 'COLLAGE') === (m.frames ?? 1) > 1) &&
        (!q || m.guestName.toLowerCase().includes(q) || (m.guestSlug || '').toLowerCase().includes(q) || (m.caption || '').toLowerCase().includes(q)),
    );
    const by: Record<Sort, (a: PhotoMoment, b: PhotoMoment) => number> = {
      NEWEST: (a, b) => b.createdAt.localeCompare(a.createdAt),
      OLDEST: (a, b) => a.createdAt.localeCompare(b.createdAt),
      REACTIONS: (a, b) => reactionsOf(b) - reactionsOf(a) || b.createdAt.localeCompare(a.createdAt),
      NAME: (a, b) => a.guestName.localeCompare(b.guestName, 'id') || b.createdAt.localeCompare(a.createdAt),
    };
    return list.sort(by[sort]);
  }, [moments, q, status, kind, sort]);

  const pages = Math.max(1, Math.ceil(filtered.length / size));
  const current = Math.min(page, pages);
  const shown = filtered.slice((current - 1) * size, current * size);
  const from = filtered.length ? (current - 1) * size + 1 : 0;
  const to = Math.min(current * size, filtered.length);

  const changed = () => {
    void client.invalidateQueries({ queryKey: queryKeys.cms.photoMoments });
    void client.invalidateQueries({ queryKey: queryKeys.cms.stats });
  };
  const remove = useMutation({
    mutationFn: cmsApi.photoMoments.remove,
    onSuccess: () => {
      changed();
      notify('Foto tamu dihapus.');
      setToDelete(null);
    },
    onError: (err: Error) => notify(err.message, 'error'),
  });
  const approve = useMutation({
    mutationFn: ({ id, approved }: { id: string; approved: boolean }) => cmsApi.photoMoments.approve(id, approved),
    onSuccess: (saved) => {
      changed();
      notify(saved.approved ? 'Foto tampil di galeri tamu.' : 'Foto disembunyikan dari tamu.');
    },
    onError: (err: Error) => notify(err.message, 'error'),
  });
  const approveAll = useMutation({
    mutationFn: cmsApi.photoMoments.approveAll,
    onSuccess: (res) => {
      changed();
      notify(res.count ? `${res.count} foto tampil di galeri tamu.` : 'Tidak ada foto yang menunggu.');
    },
    onError: (err: Error) => notify(err.message, 'error'),
  });

  const reset = () => {
    setSearch('');
    setStatus('ALL');
    setKind('ALL');
    setSort('NEWEST');
    setPage(1);
  };
  const filtersOn = Boolean(q) || status !== 'ALL' || kind !== 'ALL';

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-0 basis-full sm:basis-0 sm:flex-1">
          <span className="sr-only">Cari foto</span>
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft" aria-hidden="true" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            type="search"
            inputMode="search"
            enterKeyHint="search"
            autoComplete="off"
            placeholder="Cari nama tamu, kode, atau keterangan"
            className="pl-9"
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-ink-soft">Jenis</span>
          <Select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value as Kind);
              setPage(1);
            }}
            className="w-auto"
          >
            <option value="ALL">Semua</option>
            <option value="SINGLE">Foto tunggal</option>
            <option value="COLLAGE">Kolase</option>
          </Select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-ink-soft">Urutkan</span>
          <Select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as Sort);
              setPage(1);
            }}
            className="w-auto"
          >
            <option value="NEWEST">Terbaru</option>
            <option value="OLDEST">Terlama</option>
            <option value="REACTIONS">Reaksi terbanyak</option>
            <option value="NAME">Nama tamu</option>
          </Select>
        </label>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Status foto" className="flex flex-wrap gap-1">
          {(Object.keys(STATUS_LABEL) as Status[]).map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={status === id}
              onClick={() => {
                setStatus(id);
                setPage(1);
              }}
              className={`min-h-10 rounded-full px-4 text-sm font-semibold ${status === id ? 'bg-primary text-on-primary' : 'border border-field text-ink-soft hover:bg-paper-2'}`}
            >
              {STATUS_LABEL[id]} <span className="opacity-70">({counts[id]})</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          {filtersOn && (
            <Button variant="ghost" size="sm" onClick={reset}>
              Atur ulang filter
            </Button>
          )}
          {counts.PENDING > 0 && (
            <Button variant="secondary" size="sm" onClick={() => approveAll.mutate()} loading={approveAll.isPending}>
              Tayangkan semua yang menunggu ({counts.PENDING})
            </Button>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingState label="Memuat foto tamu..." />
      ) : error ? (
        <ErrorState title="Foto tamu belum bisa dimuat." onRetry={onRetry} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title={moments.length ? 'Tidak ada foto yang cocok' : 'Belum ada foto dari tamu'}
          detail={moments.length ? 'Coba kata kunci atau filter lain.' : 'Foto akan muncul setelah tamu yang hadir memakai kamera Photo Moments.'}
        />
      ) : (
        <ul className="mt-4 grid grid-cols-2 items-start gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {shown.map((m) => (
            <li key={m.id} className="overflow-hidden rounded-md border border-line bg-card">
              <a href={m.photoUrl} target="_blank" rel="noreferrer" className="block bg-paper-2" aria-label={`Buka foto dari ${m.guestName} di tab baru`}>
                <PhotoThumb src={m.photoUrl} />
              </a>
              <div className="p-3">
                <p className="truncate text-sm font-semibold">{m.guestName}</p>
                <p className="text-xs text-ink-soft">
                  {formatDateTime(m.createdAt)}
                  {m.look && m.look !== 'none' ? ` · ${lookById(m.look).code}` : ''}
                  {reactionsOf(m) ? ` · ${reactionsOf(m)} reaksi` : ''}
                  {(m.frames ?? 1) > 1 ? ` · kolase ${m.frames}` : ''}
                </p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {m.isPrivate && <span className="rounded-xs bg-paper-2 px-2 py-0.5 text-xs font-semibold text-ink-soft">Privat</span>}
                  {m.approved === false && <span className="rounded-xs bg-maybe-bg px-2 py-0.5 text-xs font-semibold text-maybe">Menunggu dicek</span>}
                </div>
                {m.caption && <p className="mt-1 line-clamp-2 text-sm">{m.caption}</p>}
                <div className="mt-2 flex flex-wrap gap-1">
                  <Button
                    variant={m.approved === false ? 'primary' : 'ghost'}
                    size="sm"
                    onClick={() => approve.mutate({ id: m.id, approved: m.approved === false })}
                    loading={approve.isPending && approve.variables?.id === m.id}
                  >
                    {m.approved === false ? 'Tayangkan' : 'Sembunyikan'}
                  </Button>
                  {Boolean(m.commentsCount) && (
                    <Button variant="ghost" size="sm" onClick={() => setCommentsOf(m)}>
                      {m.commentsCount} komentar
                    </Button>
                  )}
                  <a href={m.originalUrl || m.photoUrl} download className="inline-flex min-h-11 items-center rounded-sm px-3 text-[13px] font-semibold hover:bg-paper-2">
                    Unduh
                  </a>
                  <Button variant="ghost" size="sm" className="text-no" onClick={() => setToDelete(m)}>
                    Hapus
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {filtered.length > 0 && (
        <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
          <p className="text-sm text-ink-soft" aria-live="polite">
            Menampilkan {from}–{to} dari {filtered.length} foto
          </p>
          <Pagination page={current} pages={pages} onPage={setPage} label="Halaman foto" />
          <label className="flex items-center gap-2 text-sm text-ink-soft">
            Per halaman
            <Select
              value={size}
              onChange={(e) => {
                setSize(Number(e.target.value));
                setPage(1);
              }}
              className="w-auto"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
          </label>
        </div>
      )}

      <CommentsDialog photo={commentsOf} onClose={() => setCommentsOf(null)} />
      <ConfirmDialog
        open={toDelete !== null}
        title="Hapus foto ini?"
        message={`Foto dari ${toDelete?.guestName} akan hilang dari galeri tamu. Jatah fotonya kembali bertambah.`}
        confirmLabel="Hapus foto"
        busy={remove.isPending}
        onCancel={() => setToDelete(null)}
        onConfirm={() => toDelete && remove.mutate(toDelete.id)}
      />
    </div>
  );
};
