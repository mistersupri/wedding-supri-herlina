import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Link2, MessageCircle, Pencil, RefreshCw, Trash2 } from 'lucide-react';
import { cmsApi } from '../../../lib/api.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { useCopy } from '../../../hooks/useCopy.js';
import { useToast } from '../Toast.js';
import { Modal } from '../../ui/Modal.js';
import { Button } from '../../ui/Button.js';
import { Field, Input, Select } from '../../ui/Field.js';
import { Menu } from '../../ui/Menu.js';
import type { GuestCategoryInfo } from '@shared/types';

/** The link that opens the invitation and asks the visitor to pick their own name from this category. */
export const categoryUrl = (token: string) => `${window.location.origin}/?k=${encodeURIComponent(token)}`;

/** Add, rename and delete guest categories, and share the link of each one. */
export const CategoriesDialog: React.FC<{ open: boolean; onClose: () => void; onChanged: () => void }> = ({ open, onClose, onChanged }) => {
  const client = useQueryClient();
  const notify = useToast();
  const { copy, copied } = useCopy();
  const { data, isLoading } = useQuery({ queryKey: queryKeys.cms.categories, queryFn: cmsApi.categories.list, enabled: open });
  const [newName, setNewName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [deleting, setDeleting] = useState<{ cat: GuestCategoryInfo; moveTo: string } | null>(null);

  const done = (message?: string) => {
    void client.invalidateQueries({ queryKey: queryKeys.cms.categories });
    onChanged();
    if (message) notify(message);
  };
  const fail = (e: Error) => notify(e.message, 'error');
  const add = useMutation({
    mutationFn: () => cmsApi.categories.create(newName),
    onSuccess: () => {
      setNewName('');
      done('Kategori ditambahkan.');
    },
    onError: fail,
  });
  const rename = useMutation({
    mutationFn: (v: { id: string; name: string }) => cmsApi.categories.rename(v.id, v.name),
    onSuccess: () => {
      setEditing(null);
      done('Nama kategori diubah. Tamu di dalamnya ikut berpindah.');
    },
    onError: fail,
  });
  const renew = useMutation({
    mutationFn: (id: string) => cmsApi.categories.renewLink(id),
    onSuccess: () => done('Tautan baru dibuat. Tautan lama tidak berlaku lagi.'),
    onError: fail,
  });
  const remove = useMutation({
    mutationFn: (v: { id: string; moveTo: string }) => cmsApi.categories.remove(v.id, v.moveTo),
    onSuccess: (r) => {
      setDeleting(null);
      done(r.moved ? `Kategori dihapus. ${r.moved} tamu dipindahkan.` : 'Kategori dihapus.');
    },
    onError: fail,
  });

  const shareText = (c: GuestCategoryInfo) => `Anda diundang ke pernikahan kami. Buka undangan dan pilih nama Anda (${c.name}): ${categoryUrl(c.token)}`;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Kelola kategori"
      size="lg"
      description="Tambah, ubah nama, atau hapus kategori. Setiap kategori punya satu tautan: pengunjung memilih namanya sendiri dari daftar kategori itu."
    >
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (newName.trim()) add.mutate();
        }}
      >
        <div className="min-w-0 flex-1">
          <Field label="Kategori baru">{(p) => <Input {...p} value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={40} placeholder="mis. Tetangga" />}</Field>
        </div>
        <Button type="submit" loading={add.isPending} disabled={!newName.trim()}>
          Tambah
        </Button>
      </form>

      <ul className="mt-5 divide-y divide-line" aria-label="Daftar kategori">
        {isLoading && <li className="py-4 text-sm text-ink-soft">Memuat…</li>}
        {data?.map((c) => (
          <li key={c.id} className="py-3">
            {editing?.id === c.id ? (
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  rename.mutate(editing);
                }}
              >
                <Input aria-label={`Nama baru untuk ${c.name}`} value={editing.name} onChange={(e) => setEditing({ id: c.id, name: e.target.value })} maxLength={40} autoFocus />
                <Button type="submit" size="sm" loading={rename.isPending} disabled={!editing.name.trim()}>
                  <Check className="h-4 w-4" aria-hidden="true" /> Simpan
                </Button>
                <Button variant="ghost" size="sm" onClick={() => setEditing(null)}>
                  Batal
                </Button>
              </form>
            ) : (
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <div className="min-w-0 basis-full sm:flex-1 sm:basis-0">
                  <p className="font-semibold break-words">{c.name}</p>
                  <p className="text-sm text-ink-soft">{c.guestCount} tamu</p>
                </div>
                <Button variant="secondary" size="sm" onClick={() => copy(categoryUrl(c.token), c.id)}>
                  {copied === c.id ? <Check className="h-4 w-4" aria-hidden="true" /> : <Link2 className="h-4 w-4" aria-hidden="true" />}
                  {copied === c.id ? 'Tersalin' : 'Salin tautan'}
                </Button>
                <a
                  className="inline-flex min-h-9 items-center gap-2 rounded-sm border border-field px-3 text-sm font-semibold hover:bg-paper-2"
                  href={`https://wa.me/?text=${encodeURIComponent(shareText(c))}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <MessageCircle className="h-4 w-4" aria-hidden="true" /> Bagikan
                </a>
                <Menu
                  label={`Aksi untuk kategori ${c.name}`}
                  className="ml-auto border border-field bg-card"
                  items={[
                    { label: 'Ubah nama', icon: <Pencil className="h-4 w-4" aria-hidden="true" />, onSelect: () => setEditing({ id: c.id, name: c.name }) },
                    {
                      label: 'Ganti tautan',
                      icon: <RefreshCw className="h-4 w-4" aria-hidden="true" />,
                      onSelect: () => window.confirm(`Buat tautan baru untuk "${c.name}"? Tautan yang sudah dibagikan berhenti berlaku.`) && renew.mutate(c.id),
                    },
                    {
                      label: 'Hapus',
                      icon: <Trash2 className="h-4 w-4" aria-hidden="true" />,
                      danger: true,
                      separated: true,
                      onSelect: () => {
                        const others = data.filter((x) => x.id !== c.id);
                        if (!c.guestCount) return window.confirm(`Hapus kategori "${c.name}"?`) && remove.mutate({ id: c.id, moveTo: '' });
                        if (!others.length) return notify('Tambah kategori lain dulu, supaya tamu di sini punya tujuan.', 'error');
                        setDeleting({ cat: c, moveTo: others.find((o) => o.name === 'Umum')?.name ?? others[0].name });
                      },
                    },
                  ]}
                />
              </div>
            )}
            {deleting?.cat.id === c.id && (
              <div className="mt-3 rounded-sm bg-paper-2 p-3">
                <Field label={`Pindahkan ${c.guestCount} tamu ke`}>
                  {(p) => (
                    <Select {...p} value={deleting.moveTo} onChange={(e) => setDeleting({ cat: c, moveTo: e.target.value })}>
                      {data.filter((x) => x.id !== c.id).map((o) => (
                        <option key={o.id}>{o.name}</option>
                      ))}
                    </Select>
                  )}
                </Field>
                <div className="mt-3 flex gap-2">
                  <Button variant="danger" size="sm" loading={remove.isPending} onClick={() => remove.mutate({ id: c.id, moveTo: deleting.moveTo })}>
                    Hapus kategori
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => setDeleting(null)}>
                    Batal
                  </Button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm text-ink-soft">
        Tautan kategori bisa dibuka siapa saja yang memegangnya, lalu memilih nama. Bagikan hanya ke kelompok yang bersangkutan, dan ganti tautannya kalau sudah bocor ke orang lain.
      </p>
    </Modal>
  );
};
