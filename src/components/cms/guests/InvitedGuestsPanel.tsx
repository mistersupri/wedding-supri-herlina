import React, { useEffect, useMemo, useState } from 'react';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, CheckCheck, Copy, Smartphone, ExternalLink, Eye, EyeOff, FileSpreadsheet, FileText, Hash, MessageCircle, MessageSquareText, Pencil, Plus, Search, Send, SlidersHorizontal, Tag, Trash2, Undo2, Upload, Users, X } from 'lucide-react';
import { cmsApi, publicApi } from '../../../lib/api.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { formatDateTime, guestInvitationUrl, timeAgo } from '../../../lib/format.js';
import { loadTemplate, renderInvite, whatsappLink, type CoupleInfo, type MessageKind } from '../../../lib/inviteMessage.js';
import { buildXlsx } from '../../../lib/xlsx.js';
import { useDebounce } from '../../../hooks/useDebounce.js';
import { useCopy } from '../../../hooks/useCopy.js';
import { Stat } from '../CmsPage.js';
import { WhatsappBlastDialog } from './WhatsappBlastDialog.js';
import { SingleDeviceToggle } from './SingleDeviceToggle.js';
import { useToast } from '../Toast.js';
import { InviteQueueModal, InviteTemplateModal, type QueueJob } from './InviteSender.js';
import { GuestImportModal } from './GuestImportModal.js';
import { useCategoryNames } from './useCategoryNames.js';
import { CategoriesDialog } from './CategoriesDialog.js';
import { GuestForm, emptyGuest, guestToInput } from './GuestForm.js';
import { Button, buttonClass } from '../../ui/Button.js';
import { Menu } from '../../ui/Menu.js';
import { Pagination } from '../../ui/Pagination.js';
import { Field, Input, Select } from '../../ui/Field.js';
import { ConfirmDialog, Modal } from '../../ui/Modal.js';
import { Chip, StatusChip } from '../../ui/StatusChip.js';
import { EmptyState, ErrorState, LoadingState, Spinner } from '../../ui/StateView.js';
import type { GuestBulkAction, GuestListQuery, InvitedGuest, InvitedGuestInput } from '@shared/types';

const PAGE_SIZES = [15, 30, 50, 100];
const SIDE_FILTER_LABEL = { ALL: '', GROOM: 'Pihak pria', BRIDE: 'Pihak wanita', NONE: 'Pihak belum ditentukan' } as const;

type Edit = { kind: 'category' | 'pax' | 'table'; value: string } | null;

/** Every guest matching the filters, fetched page by page (for export and the sending queue). */
async function fetchAllMatching(q: GuestListQuery) {
  const out: InvitedGuest[] = [];
  for (let page = 1; ; page++) {
    const res = await cmsApi.invitedGuests.page({ ...q, page, pageSize: 200 });
    out.push(...res.data);
    if (out.length >= res.total || res.data.length === 0) return out;
  }
}

export const InvitedGuestsPanel: React.FC = () => {
  const client = useQueryClient();
  const notify = useToast();
  const { copy, copied } = useCopy();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('ALL');
  const [sent, setSent] = useState<'ALL' | 'SENT' | 'UNSENT'>('ALL');
  const [attendance, setAttendance] = useState<'ALL' | 'CHECKED_IN' | 'NOT_CHECKED_IN'>('ALL');
  const [opened, setOpened] = useState<'ALL' | 'OPENED' | 'UNOPENED'>('ALL');
  const [rsvp, setRsvp] = useState<'ALL' | 'REPLIED' | 'NOT_REPLIED'>('ALL');
  const [side, setSide] = useState<NonNullable<GuestListQuery['side']>>('ALL');
  const [sort, setSort] = useState<NonNullable<GuestListQuery['sort']>>('NAME');
  const [pageSize, setPageSize] = useState(15);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<{ guest: InvitedGuest | null } | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [blastOpen, setBlastOpen] = useState(false);
  const [categoriesOpen, setCategoriesOpen] = useState(false);
  const [job, setJob] = useState<QueueJob | null>(null);
  const [queueOpen, setQueueOpen] = useState(false);
  const [template, setTemplate] = useState(() => loadTemplate('invite'));
  const [toDelete, setToDelete] = useState<InvitedGuest | null>(null);
  const [bulkDelete, setBulkDelete] = useState(false);
  const [bulkEdit, setBulkEdit] = useState<Edit>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const q = useDebounce(search, 300).trim();

  const params: GuestListQuery = { search: q, category, side, sent, attendance, opened, rsvp, sort };
  const filterKey = JSON.stringify(params);
  // A new search or filter starts at page 1; an old selection stays only while the list is unchanged.
  useEffect(() => {
    setPage(1);
    setSelected(new Set());
  }, [filterKey, pageSize]);

  const query = useQuery({
    queryKey: [...queryKeys.cms.invitedGuests, 'page', filterKey, page, pageSize],
    queryFn: () => cmsApi.invitedGuests.page({ ...params, page, pageSize }),
    placeholderData: keepPreviousData,
  });
  const result = query.data;
  const guests = result?.data ?? [];
  const total = result?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const stats = result?.stats;
  const resultCategories = useMemo(() => result?.categories ?? [], [result?.categories]);
  const categories = useCategoryNames(resultCategories);

  const invitation = useQuery({ queryKey: queryKeys.invitation, queryFn: publicApi.invitation, staleTime: 5 * 60_000 });
  const couple: CoupleInfo = invitation.data ?? { groomName: 'kami', brideName: '', groomShortName: 'kami', brideShortName: '' };
  const inviteMessage = (g: InvitedGuest) => renderInvite(template, g, couple);
  const waLink = (g: InvitedGuest) => whatsappLink(g.phone, inviteMessage(g));

  const refresh = () => client.invalidateQueries({ queryKey: queryKeys.cms.invitedGuests });
  const onError = (err: Error) => notify(err.message, 'error');

  const pageIds = guests.map((g) => g.id);
  const pageSelected = pageIds.filter((id) => selected.has(id)).length;
  const allMatchingSelected = total > 0 && (result?.ids ?? []).every((id) => selected.has(id));
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const togglePage = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (pageSelected === pageIds.length) pageIds.forEach((id) => next.delete(id));
      else pageIds.forEach((id) => next.add(id));
      return next;
    });
  const ids = [...selected];

  const save = useMutation({
    mutationFn: ({ id, input }: { id?: string; input: InvitedGuestInput }) =>
      id ? cmsApi.invitedGuests.update(id, input) : cmsApi.invitedGuests.create(input),
    onSuccess: (g, { id }) => {
      refresh();
      notify(id ? 'Data tamu diperbarui.' : `${g.name} ditambahkan dengan kode ${g.slug}.`);
      setEditing(null);
    },
    onError,
  });
  const importMany = useMutation({
    mutationFn: ({ guests: list, skip }: { guests: InvitedGuestInput[]; skip: boolean }) => cmsApi.invitedGuests.createMany(list, skip),
    onSuccess: (res) => {
      refresh();
      notify(res.message || `${res.created.length} tamu ditambahkan.`);
      setImportOpen(false);
    },
    onError,
  });
  const markSent = useMutation({
    mutationFn: ({ ids: list, value }: { ids: string[]; value: boolean }) => cmsApi.invitedGuests.markSent(list, value),
    onSuccess: refresh,
    onError,
  });
  const resetOpened = useMutation({
    mutationFn: (list: string[]) => cmsApi.invitedGuests.bulk(list, { action: 'unopened' }),
    onSuccess: (res) => {
      refresh();
      notify(res.count > 1 ? `${res.count} tamu dikembalikan ke belum dibuka.` : 'Status dikembalikan ke belum dibuka.');
    },
    onError,
  });
  const resetDevice = useMutation({
    mutationFn: (list: string[]) => cmsApi.invitedGuests.bulk(list, { action: 'resetDevice' }),
    onSuccess: (res) => {
      refresh();
      notify(res.count > 1 ? `${res.count} tamu bisa membuka undangan di perangkat baru.` : 'Perangkat dilepas. Tamu bisa membuka undangan di perangkat baru.');
    },
    onError,
  });
  const remove = useMutation({
    mutationFn: cmsApi.invitedGuests.remove,
    onSuccess: () => {
      refresh();
      notify('Tamu dihapus dari daftar.');
      setToDelete(null);
    },
    onError,
  });
  const bulk = useMutation({
    mutationFn: (op: GuestBulkAction) => cmsApi.invitedGuests.bulk(ids, op),
    onSuccess: (res, op) => {
      refresh();
      notify(`${res.count} tamu diperbarui.`);
      setBulkEdit(null);
      if (op.action === 'delete') {
        setBulkDelete(false);
        setSelected(new Set());
      }
    },
    onError,
  });

  const selectedGuests = async () => {
    const all = await fetchAllMatching(params);
    return all.filter((g) => selected.has(g.id));
  };
  const exportXlsx = async () => {
    setBusy(true);
    try {
      const list = selected.size ? await selectedGuests() : await fetchAllMatching(params);
      const rows = [
        ['Nama', 'Kategori', 'Pihak', 'Kursi', 'Telepon', 'Instansi', 'Meja', 'Catatan', 'Instagram', 'Kode', 'Terkirim', 'Dibuka', 'Terakhir dibuka', 'Hadir'],
        ...list.map((g) => [g.name, g.category, g.side === 'GROOM' ? 'Pria' : g.side === 'BRIDE' ? 'Wanita' : '', String(g.pax), g.phone || '', g.organization || '', g.tableNumber || '', g.customNote || '', g.instagram || '', g.slug, g.invitationSent ? 'ya' : '', g.firstOpenedAt ? 'ya' : '', g.lastOpenedAt ? formatDateTime(g.lastOpenedAt) : '', g.isCheckedIn ? 'ya' : '']),
      ];
      const url = URL.createObjectURL(buildXlsx(rows, 'Tamu', [26, 14, 8, 20, 10, 28, 18, 8, 10, 10, 20, 8]));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'daftar-tamu.xlsx' });
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      onError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const openInviteQueue = async () => {
    setBusy(true);
    try {
      const guests = selected.size ? await selectedGuests() : await fetchAllMatching({ ...params, sent: 'UNSENT' });
      setJob({ kind: 'invite', title: 'Kirim undangan berurutan', guests });
      setQueueOpen(true);
    } catch (e) {
      onError(e as Error);
    } finally {
      setBusy(false);
    }
  };
  const filterCount = [category !== 'ALL', side !== 'ALL', sent !== 'ALL', opened !== 'ALL', rsvp !== 'ALL', attendance !== 'ALL', sort !== 'NAME'].filter(Boolean).length;
  const resetFilters = () => {
    setCategory('ALL');
    setSide('ALL');
    setSent('ALL');
    setOpened('ALL');
    setRsvp('ALL');
    setAttendance('ALL');
    setSort('NAME');
  };
  const activeChips: { label: string; clear: () => void }[] = [
    ...(category !== 'ALL' ? [{ label: category, clear: () => setCategory('ALL') }] : []),
    ...(side !== 'ALL' ? [{ label: SIDE_FILTER_LABEL[side], clear: () => setSide('ALL') }] : []),
    ...(sent !== 'ALL' ? [{ label: sent === 'SENT' ? 'Sudah dikirim' : 'Belum dikirim', clear: () => setSent('ALL') }] : []),
    ...(opened !== 'ALL' ? [{ label: opened === 'OPENED' ? 'Sudah dibuka' : 'Belum dibuka', clear: () => setOpened('ALL') }] : []),
    ...(rsvp !== 'ALL' ? [{ label: rsvp === 'REPLIED' ? 'Sudah RSVP' : 'Belum RSVP', clear: () => setRsvp('ALL') }] : []),
    ...(attendance !== 'ALL' ? [{ label: attendance === 'CHECKED_IN' ? 'Sudah hadir' : 'Belum hadir', clear: () => setAttendance('ALL') }] : []),
  ];

  const filtersActive = Boolean(q) || category !== 'ALL' || side !== 'ALL' || sent !== 'ALL' || opened !== 'ALL' || rsvp !== 'ALL' || attendance !== 'ALL';

  return (
    <div>
      <SingleDeviceToggle onChanged={refresh} />
      {stats && (
        <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-5">
          <Stat label="Undangan" value={stats.totalInvited} detail={`${stats.totalPaxAllocated} kursi`} />
          <Stat
            label="Sudah dikirim"
            value={result?.sentCount ?? 0}
            detail={`${stats.totalInvited ? Math.round(((result?.sentCount ?? 0) / stats.totalInvited) * 100) : 0}% dari daftar`}
          />
          <Stat
            label="Sudah dibuka"
            value={result?.openedCount ?? 0}
            detail={`${stats.totalInvited ? Math.round(((result?.openedCount ?? 0) / stats.totalInvited) * 100) : 0}% dari daftar`}
          />
          <Stat label="Sudah hadir" value={stats.totalCheckedIn} detail={`${stats.totalActualPax} orang datang`} />
          <div className="col-span-2 lg:col-span-1 [&>div]:h-full">
            <Stat label="Belum hadir" value={stats.totalRemaining} detail={`dari ${stats.totalInvited} undangan`} />
          </div>
        </div>
      )}

      <div id="guest-list" className="flex scroll-mt-4 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-0 basis-full sm:basis-0 sm:flex-1">
            <span className="sr-only">Cari tamu</span>
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-ink-soft" aria-hidden="true" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              type="search" inputMode="search" enterKeyHint="search" autoComplete="off" placeholder="Cari nama, kode, telepon, meja, Instagram"
              className="pl-9"
            />
          </label>
          <Button variant="secondary" onClick={() => setFilterOpen(true)} aria-haspopup="dialog" className={filterCount ? '!border-primary' : ''}>
            <SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Filter
            {filterCount > 0 && (
              <span className="grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1 text-[11px] leading-none text-on-primary">{filterCount}</span>
            )}
          </Button>
          <Button onClick={() => setEditing({ guest: null })} className="ml-auto sm:ml-0">
            <Plus className="h-4 w-4" aria-hidden="true" /> Tambah tamu
          </Button>
          <Menu
            label="Menu daftar tamu"
            className="border border-field bg-card"
            items={[
              { label: 'Kirim undangan', icon: <Send className="h-4 w-4" aria-hidden="true" />, onSelect: openInviteQueue, disabled: busy },
              { label: 'Kirim otomatis (WhatsApp)', icon: <Bot className="h-4 w-4" aria-hidden="true" />, onSelect: () => setBlastOpen(true) },
              { label: 'Kelola kategori', icon: <Tag className="h-4 w-4" aria-hidden="true" />, onSelect: () => setCategoriesOpen(true) },
              { label: 'Atur pesan', icon: <MessageSquareText className="h-4 w-4" aria-hidden="true" />, onSelect: () => setTemplateOpen(true) },
              { label: 'Impor daftar', icon: <Upload className="h-4 w-4" aria-hidden="true" />, onSelect: () => setImportOpen(true), separated: true },
              { label: 'Ekspor Excel', icon: <FileSpreadsheet className="h-4 w-4" aria-hidden="true" />, onSelect: exportXlsx, disabled: busy },
              { label: 'Ekspor CSV', icon: <FileText className="h-4 w-4" aria-hidden="true" />, onSelect: () => cmsApi.exportGuests().catch((e: Error) => notify(e.message, 'error')) },
            ]}
          />
        </div>
        {activeChips.length > 0 && (
          <ul className="flex flex-wrap items-center gap-1.5" aria-label="Filter aktif">
            {activeChips.map((c) => (
              <li key={c.label}>
                <button
                  type="button"
                  onClick={c.clear}
                  className="inline-flex min-h-8 items-center gap-1 rounded-full border border-field bg-card py-0.5 pr-1.5 pl-3 text-[13px] font-semibold hover:bg-paper-2"
                  aria-label={`Hapus filter ${c.label}`}
                >
                  {c.label} <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </li>
            ))}
            <li>
              <button type="button" onClick={resetFilters} className="min-h-8 px-2 text-[13px] text-primary underline underline-offset-4">
                Hapus semua
              </button>
            </li>
          </ul>
        )}
      </div>

      {selected.size > 0 && (
        <div
          role="region"
          aria-label="Aksi untuk tamu terpilih"
          className="fixed inset-x-0 bottom-0 z-30 border-t border-primary bg-card px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] shadow-[0_-6px_20px_rgb(0_0_0/0.12)] md:sticky md:top-2 md:bottom-auto md:mt-4 md:flex md:items-center md:gap-3 md:rounded-md md:border md:px-3 md:py-2 md:shadow-md"
        >
          <div className="flex items-center justify-between gap-2 md:flex-1">
            <p className="min-w-0 pl-1 text-sm font-semibold">
              {selected.size} tamu dipilih
              {!allMatchingSelected && total > selected.size && (
                <button type="button" className="ml-2 min-h-11 font-normal whitespace-nowrap text-primary underline underline-offset-4" onClick={() => setSelected(new Set(result?.ids))}>
                  Pilih semua {total}
                </button>
              )}
            </p>
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
              <X className="h-4 w-4" aria-hidden="true" /> Batal
            </Button>
          </div>
          <div className="mt-1 grid grid-cols-3 gap-1.5 md:mt-0 md:flex md:flex-wrap md:justify-end">
            <Button variant="secondary" size="sm" disabled={bulk.isPending} onClick={() => bulk.mutate({ action: 'sent', value: true })}>
              <CheckCheck className="h-4 w-4" aria-hidden="true" /> Terkirim
            </Button>
            <Button variant="secondary" size="sm" disabled={bulk.isPending} onClick={() => bulk.mutate({ action: 'sent', value: false })}>
              <Undo2 className="h-4 w-4" aria-hidden="true" /> Belum kirim
            </Button>
            <Button variant="secondary" size="sm" disabled={resetDevice.isPending} onClick={() => resetDevice.mutate(ids)}>
              <Smartphone className="h-4 w-4" aria-hidden="true" /> Reset perangkat
            </Button>
            <Button variant="secondary" size="sm" disabled={resetOpened.isPending} onClick={() => resetOpened.mutate(ids)}>
              <EyeOff className="h-4 w-4" aria-hidden="true" /> Reset dibuka
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setBulkEdit({ kind: 'category', value: categories[0] ?? 'Umum' })}>
              <Tag className="h-4 w-4" aria-hidden="true" /> Kategori
            </Button>
            <Button variant="secondary" size="sm" disabled={bulk.isPending} onClick={() => bulk.mutate({ action: 'side', value: 'GROOM' })}>
              Pihak pria
            </Button>
            <Button variant="secondary" size="sm" disabled={bulk.isPending} onClick={() => bulk.mutate({ action: 'side', value: 'BRIDE' })}>
              Pihak wanita
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setBulkEdit({ kind: 'pax', value: '2' })}>
              <Users className="h-4 w-4" aria-hidden="true" /> Kursi
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setBulkEdit({ kind: 'table', value: '' })}>
              <Hash className="h-4 w-4" aria-hidden="true" /> Meja
            </Button>
            <Button variant="danger" size="sm" onClick={() => setBulkDelete(true)}>
              <Trash2 className="h-4 w-4" aria-hidden="true" /> Hapus
            </Button>
          </div>
        </div>
      )}

      <div className={`mt-4 overflow-hidden rounded-md border border-line bg-card ${selected.size > 0 ? 'mb-20 md:mb-0' : ''}`}>
        {query.isLoading ? (
          <LoadingState label="Memuat daftar tamu..." />
        ) : query.isError ? (
          <ErrorState title="Daftar tamu belum bisa dimuat." onRetry={() => query.refetch()} />
        ) : guests.length === 0 ? (
          <EmptyState
            title={filtersActive ? 'Tidak ada tamu yang cocok' : 'Daftar tamu masih kosong'}
            detail={filtersActive ? 'Ubah kata kunci atau saringan.' : 'Tambah satu per satu atau impor dari file Excel.'}
          />
        ) : (
          <>
            <label className="flex min-h-11 items-center gap-3 border-b border-line bg-paper-2 px-4 text-sm font-semibold">
              <input
                type="checkbox"
                className="h-5 w-5 accent-[var(--primary)]"
                checked={pageSelected === pageIds.length}
                ref={(el) => {
                  if (el) el.indeterminate = pageSelected > 0 && pageSelected < pageIds.length;
                }}
                onChange={togglePage}
              />
              Pilih halaman ini
              <span className="ml-auto font-normal text-ink-soft">{total} tamu</span>
            </label>
            <ul className={`divide-y divide-line transition-opacity ${query.isPlaceholderData ? 'opacity-60' : ''}`}>
              {guests.map((g) => {
                const wa = waLink(g);
                return (
                  <li key={g.id} className={`grid grid-cols-[auto_1fr_auto] items-center gap-x-1 gap-y-1 p-3 pr-2 md:grid-cols-[auto_1fr_auto_auto] md:gap-x-3 md:p-4 md:pr-3 ${selected.has(g.id) ? 'bg-paper-2' : ''}`}>
                    <label className="flex h-11 w-11 items-center justify-center">
                      <span className="sr-only">Pilih {g.name}</span>
                      <input type="checkbox" className="h-5 w-5 accent-[var(--primary)]" checked={selected.has(g.id)} onChange={() => toggle(g.id)} />
                    </label>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <p className="font-semibold break-words">{g.name}</p>
                        <span className="display-numeral rounded-xs bg-paper-2 px-1.5 text-sm tracking-widest">{g.slug}</span>
                        {g.isCheckedIn && <Chip tone="ok">Hadir</Chip>}
                        {g.firstOpenedAt ? (
                          <span title={`Pertama dibuka ${formatDateTime(g.firstOpenedAt)}`}>
                            <Chip tone="ok">
                              <Eye className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
                              Dibuka{g.lastOpenedAt ? ` ${timeAgo(g.lastOpenedAt)}` : ''}
                              {(g.openCount ?? 0) > 1 ? ` · ${g.openCount}×` : ''}
                            </Chip>
                          </span>
                        ) : (
                          g.invitationSent && <Chip tone="neutral">Belum dibuka</Chip>
                        )}
                        {g.deviceBound && (
                          <span title="Undangan terkunci ke perangkat pertama yang membukanya">
                            <Chip tone="neutral">
                              <Smartphone className="mr-1 h-3.5 w-3.5" aria-hidden="true" />1 perangkat
                            </Chip>
                          </span>
                        )}
                        {g.rsvp ? <StatusChip status={g.rsvp} suffix="RSVP" /> : g.firstOpenedAt && <Chip tone="maybe">Belum RSVP</Chip>}
                      </div>
                      {g.organization && <p className="mt-0.5 text-sm break-words text-ink">{g.organization}</p>}
                      <p className="mt-0.5 text-sm break-words text-ink-soft">
                        {g.category}{g.side ? ` · ${g.side === 'GROOM' ? 'Pihak pria' : 'Pihak wanita'}` : ''} · {g.pax} kursi{g.tableNumber ? ` · ${g.tableNumber}` : ''}
                        {g.phone ? ` · ${g.phone}` : ''}
                      </p>
                    </div>
                    <div className="col-start-2 col-span-2 row-start-2 mt-1 md:col-span-1 md:col-start-auto md:row-start-auto md:mt-0">
                      {wa ? (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noreferrer"
                          onClick={() => !g.invitationSent && markSent.mutate({ ids: [g.id], value: true })}
                          className={buttonClass('primary', 'sm')}
                        >
                          <MessageCircle className="h-4 w-4" aria-hidden="true" /> Kirim WhatsApp<span className="sr-only"> ke {g.name}</span>
                        </a>
                      ) : (
                        <Button variant="secondary" size="sm" onClick={() => copy(inviteMessage(g), g.id)}>
                          {copied === g.id ? <CheckCheck className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
                          {copied === g.id ? 'Pesan tersalin' : 'Salin pesan'}
                        </Button>
                      )}
                    </div>
                    <div className="col-start-3 row-start-1 md:col-start-auto md:row-start-auto">
                      <Menu
                        label={`Aksi untuk ${g.name}`}
                        items={[
                          { label: 'Ubah', icon: <Pencil className="h-4 w-4" aria-hidden="true" />, onSelect: () => setEditing({ guest: g }) },
                          ...(wa ? [{ label: copied === g.id ? 'Pesan tersalin' : 'Salin pesan', icon: <Copy className="h-4 w-4" aria-hidden="true" />, onSelect: () => copy(inviteMessage(g), g.id) }] : []),
                          { label: g.invitationSent ? 'Batalkan terkirim' : 'Tandai terkirim', icon: <CheckCheck className="h-4 w-4" aria-hidden="true" />, onSelect: () => markSent.mutate({ ids: [g.id], value: !g.invitationSent }) },
                          ...(g.deviceBound ? [{ label: 'Reset perangkat', icon: <Smartphone className="h-4 w-4" aria-hidden="true" />, onSelect: () => resetDevice.mutate([g.id]) }] : []),
                          ...(g.firstOpenedAt ? [{ label: 'Reset status dibuka', icon: <EyeOff className="h-4 w-4" aria-hidden="true" />, onSelect: () => resetOpened.mutate([g.id]) }] : []),
                          { label: 'Buka undangan', icon: <ExternalLink className="h-4 w-4" aria-hidden="true" />, href: guestInvitationUrl(g) },
                          { label: 'Hapus', icon: <Trash2 className="h-4 w-4" aria-hidden="true" />, onSelect: () => setToDelete(g), danger: true, separated: true },
                        ]}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>

      {total > 0 && (
        <div className={`mt-5 flex flex-col items-center gap-3 text-sm text-ink-soft md:flex-row md:justify-between ${selected.size > 0 ? 'mb-20 md:mb-0' : ''}`}>
          <p className="md:order-1 md:flex-1">
            Menampilkan {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, total)} dari {total} tamu
          </p>
          <div className="order-first md:order-2">
            <Pagination page={page} pages={pages} onPage={setPage} label="Halaman tamu" />
          </div>
          <label className="flex items-center gap-2 md:order-3 md:flex-1 md:justify-end">
            Per halaman
            <Select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} className="!min-h-10 !w-auto !py-1">
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          </label>
        </div>
      )}

      <Modal
        open={filterOpen}
        onClose={() => setFilterOpen(false)}
        title="Filter tamu"
        description="Hasil daftar langsung menyesuaikan."
        footer={
          <>
            <Button variant="ghost" onClick={resetFilters} disabled={filterCount === 0}>
              Atur ulang
            </Button>
            <Button onClick={() => setFilterOpen(false)}>Lihat {total} tamu</Button>
          </>
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kategori">
            {(p) => (
              <Select {...p} value={category} onChange={(e) => setCategory(e.target.value)}>
                <option value="ALL">Semua kategori</option>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="Pihak">
            {(p) => (
              <Select {...p} value={side} onChange={(e) => setSide(e.target.value as typeof side)}>
                <option value="ALL">Semua</option>
                <option value="GROOM">Pihak pria</option>
                <option value="BRIDE">Pihak wanita</option>
                <option value="NONE">Belum ditentukan</option>
              </Select>
            )}
          </Field>
          <Field label="Pengiriman">
            {(p) => (
              <Select {...p} value={sent} onChange={(e) => setSent(e.target.value as typeof sent)}>
                <option value="ALL">Semua</option>
                <option value="UNSENT">Belum dikirim</option>
                <option value="SENT">Sudah dikirim</option>
              </Select>
            )}
          </Field>
          <Field label="Undangan dibuka">
            {(p) => (
              <Select {...p} value={opened} onChange={(e) => setOpened(e.target.value as typeof opened)}>
                <option value="ALL">Semua</option>
                <option value="OPENED">Sudah dibuka</option>
                <option value="UNOPENED">Belum dibuka</option>
              </Select>
            )}
          </Field>
          <Field label="RSVP">
            {(p) => (
              <Select {...p} value={rsvp} onChange={(e) => setRsvp(e.target.value as typeof rsvp)}>
                <option value="ALL">Semua</option>
                <option value="REPLIED">Sudah RSVP</option>
                <option value="NOT_REPLIED">Belum RSVP</option>
              </Select>
            )}
          </Field>
          <Field label="Kehadiran">
            {(p) => (
              <Select {...p} value={attendance} onChange={(e) => setAttendance(e.target.value as typeof attendance)}>
                <option value="ALL">Semua</option>
                <option value="CHECKED_IN">Sudah hadir</option>
                <option value="NOT_CHECKED_IN">Belum hadir</option>
              </Select>
            )}
          </Field>
          <Field label="Urutkan">
            {(p) => (
              <Select {...p} value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                <option value="NAME">Nama</option>
                <option value="NEWEST">Terbaru ditambahkan</option>
                <option value="CATEGORY">Kategori</option>
                <option value="CODE">Kode</option>
              </Select>
            )}
          </Field>
        </div>
      </Modal>

      <InviteTemplateModal
        open={templateOpen}
        onClose={() => setTemplateOpen(false)}
        couple={couple}
        sample={guests[0]}
        onSaved={(_kind, text) => setTemplate(text)}
      />
      <CategoriesDialog open={categoriesOpen} onClose={() => setCategoriesOpen(false)} onChanged={refresh} />
      <WhatsappBlastDialog
        open={blastOpen}
        onClose={() => setBlastOpen(false)}
        couple={couple}
        loadGuests={() => (selected.size ? selectedGuests() : fetchAllMatching({ ...params, sent: 'UNSENT' }))}
        onChanged={refresh}
      />
      <InviteQueueModal
        open={queueOpen}
        onClose={() => setQueueOpen(false)}
        job={job}
        couple={couple}
        onSent={(_kind, id) => markSent.mutate({ ids: [id], value: true })}
      />

      <Modal
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={editing?.guest ? 'Ubah tamu' : 'Tambah tamu'}
        description={editing?.guest ? `Kode undangan: ${editing.guest.slug}` : 'Kode 4 karakter dibuat otomatis.'}
        size="lg"
        footer={
          <>
            <Button variant="ghost" onClick={() => setEditing(null)}>
              Batal
            </Button>
            <Button type="submit" form="guest-form" loading={save.isPending}>
              Simpan
            </Button>
          </>
        }
      >
        {editing && (
          <GuestForm
            key={editing.guest?.id || 'new'}
            id="guest-form"
            initial={editing.guest ? guestToInput(editing.guest) : emptyGuest()}
            onSubmit={(input) => save.mutate({ id: editing.guest?.id, input })}
          />
        )}
      </Modal>

      <GuestImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        busy={importMany.isPending}
        onImport={(list, skip) => importMany.mutate({ guests: list, skip })}
      />

      <Modal
        open={bulkEdit !== null}
        onClose={() => setBulkEdit(null)}
        title={bulkEdit?.kind === 'category' ? 'Ubah kategori' : bulkEdit?.kind === 'pax' ? 'Ubah jumlah kursi' : 'Atur nomor meja'}
        description={`Berlaku untuk ${selected.size} tamu terpilih.`}
        footer={
          <>
            <Button variant="ghost" onClick={() => setBulkEdit(null)}>
              Batal
            </Button>
            <Button
              loading={bulk.isPending}
              onClick={() =>
                bulkEdit &&
                bulk.mutate(
                  bulkEdit.kind === 'pax'
                    ? { action: 'pax', value: Number(bulkEdit.value) }
                    : bulkEdit.kind === 'category'
                      ? { action: 'category', value: bulkEdit.value }
                      : { action: 'table', value: bulkEdit.value },
                )
              }
              disabled={bulkEdit?.kind === 'category' && !bulkEdit.value.trim()}
            >
              Terapkan
            </Button>
          </>
        }
      >
        {bulkEdit && (
          <Field
            label={bulkEdit.kind === 'category' ? 'Kategori' : bulkEdit.kind === 'pax' ? 'Kursi per tamu' : 'Nomor meja'}
            hint={bulkEdit.kind === 'table' ? 'Kosongkan untuk menghapus nomor meja.' : undefined}
          >
            {(p) =>
              bulkEdit.kind === 'pax' ? (
                <Input {...p} type="number" min={1} max={50} inputMode="numeric" value={bulkEdit.value} onChange={(e) => setBulkEdit({ ...bulkEdit, value: e.target.value })} />
              ) : (
                <Input
                  {...p}
                  list={bulkEdit.kind === 'category' ? 'guest-categories' : undefined}
                  maxLength={40}
                  value={bulkEdit.value}
                  onChange={(e) => setBulkEdit({ ...bulkEdit, value: e.target.value })}
                />
              )
            }
          </Field>
        )}
        <datalist id="guest-categories">
          {categories.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
      </Modal>

      <ConfirmDialog
        open={bulkDelete}
        title={`Hapus ${selected.size} tamu?`}
        message="Tamu terpilih dihapus dari daftar dan tautan undangannya tidak lagi membuka fitur tamu. Tindakan ini tidak bisa dibatalkan."
        confirmLabel={`Hapus ${selected.size} tamu`}
        busy={bulk.isPending}
        onCancel={() => setBulkDelete(false)}
        onConfirm={() => bulk.mutate({ action: 'delete' })}
      />

      <ConfirmDialog
        open={toDelete !== null}
        title="Hapus tamu?"
        message={`${toDelete?.name} (kode ${toDelete?.slug}) akan dihapus. Tautan undangannya tidak lagi membuka fitur tamu.`}
        confirmLabel="Hapus tamu"
        busy={remove.isPending}
        onCancel={() => setToDelete(null)}
        onConfirm={() => toDelete && remove.mutate(toDelete.id)}
      />
    </div>
  );
};
