import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Pause, Play, RotateCcw, Trash2 } from 'lucide-react';
import { cmsApi } from '../../../lib/api.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { loadTemplate, renderInvite, type CoupleInfo } from '../../../lib/inviteMessage.js';
import { useToast } from '../Toast.js';
import { Modal } from '../../ui/Modal.js';
import { Button } from '../../ui/Button.js';
import { Checkbox, Field, Input } from '../../ui/Field.js';
import { Chip } from '../../ui/StatusChip.js';
import type { InvitedGuest, WhatsappSettings, WhatsappSettingsInput } from '@shared/types';

const STATE_LABEL = { idle: 'Tidak berjalan', running: 'Berjalan', paused: 'Dijeda' } as const;

const untilText = (iso: string | null, tick: number) => {
  if (!iso) return '';
  void tick;
  const sec = Math.round((new Date(iso).getTime() - Date.now()) / 1000);
  if (sec <= 0) return 'sebentar lagi';
  if (sec < 90) return `${sec} detik lagi`;
  if (sec < 5400) return `${Math.round(sec / 60)} menit lagi`;
  return new Date(iso).toLocaleString('id-ID', { weekday: 'short', hour: '2-digit', minute: '2-digit' });
};

/**
 * Sends the invitations by itself through a self-hosted Evolution API: a random wait between messages, a rest after
 * every batch, a daily limit and sending hours. It uses the unofficial WhatsApp route, which can get a number banned.
 */
export const WhatsappBlastDialog: React.FC<{
  open: boolean;
  onClose: () => void;
  couple: CoupleInfo;
  /** The guests to put in the queue: the ticked ones, or everyone who has not been sent an invitation yet. */
  loadGuests: () => Promise<InvitedGuest[]>;
  onChanged: () => void;
}> = ({ open, onClose, couple, loadGuests, onChanged }) => {
  const client = useQueryClient();
  const notify = useToast();
  const [tick, setTick] = useState(0);
  const status = useQuery({ queryKey: queryKeys.cms.whatsappStatus, queryFn: cmsApi.whatsapp.status, enabled: open, refetchInterval: open ? 4000 : false });
  const settings = useQuery({ queryKey: queryKeys.cms.whatsappSettings, queryFn: cmsApi.whatsapp.settings, enabled: open });
  useEffect(() => {
    if (!open) return;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [open]);

  const refresh = () => {
    void client.invalidateQueries({ queryKey: queryKeys.cms.whatsappStatus });
    onChanged();
  };
  const fail = (e: Error) => notify(e.message, 'error');
  const control = useMutation({
    mutationFn: (op: 'start' | 'pause' | 'cancel') => cmsApi.whatsapp[op](),
    onSuccess: (s) => {
      client.setQueryData(queryKeys.cms.whatsappStatus, s);
      onChanged();
    },
    onError: fail,
  });
  const retry = useMutation({
    mutationFn: cmsApi.whatsapp.retry,
    onSuccess: (r) => {
      notify(`${r.count} pesan gagal dimasukkan lagi ke antrean.`);
      refresh();
    },
    onError: fail,
  });
  const enqueue = useMutation({
    mutationFn: async () => {
      const guests = await loadGuests();
      const template = loadTemplate('invite');
      const items = guests.filter((g) => !g.invitationSent).map((g) => ({ guestId: g.id, message: renderInvite(template, g, couple) }));
      if (!items.length) throw new Error('Semua tamu yang dipilih sudah ditandai terkirim.');
      return cmsApi.whatsapp.enqueue(items);
    },
    onSuccess: (r) => {
      const extra = [r.alreadyQueued && `${r.alreadyQueued} sudah ada di antrean`, r.noPhone && `${r.noPhone} tanpa nomor`].filter(Boolean).join(', ');
      notify(`${r.queued} tamu masuk antrean${extra ? ` (${extra})` : ''}.`);
      refresh();
    },
    onError: fail,
  });

  const s = status.data;
  const queued = s?.counts.QUEUED ?? 0;
  const busy = control.isPending || enqueue.isPending;

  return (
    <Modal open={open} onClose={onClose} title="Kirim otomatis lewat WhatsApp" size="lg" description="Pesan dikirim satu per satu dengan jeda acak, supaya mirip orang mengetik sendiri.">
      <div className="flex flex-col gap-5">
        <p className="flex gap-2 rounded-sm bg-maybe-bg p-3 text-sm text-maybe">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Jalur ini tidak resmi dan nomor tetap bisa diblokir WhatsApp. Pakai nomor cadangan, kirim hanya ke tamu yang mengenal Anda, dan biarkan pengaturan jeda di bawah tetap aman.
          </span>
        </p>

        <section aria-label="Status pengiriman" className="rounded-md border border-line p-4">
          <div className="flex flex-wrap items-center gap-2">
            <Chip tone={s?.state === 'running' ? 'ok' : s?.state === 'paused' ? 'maybe' : 'neutral'}>{s ? STATE_LABEL[s.state] : 'Memuat…'}</Chip>
            {s?.state === 'running' && s.nextSendAt && <span className="text-sm text-ink-soft">Pesan berikutnya {untilText(s.nextSendAt, tick)}</span>}
          </div>
          {s?.pausedReason && <p className="mt-2 text-sm text-no">{s.pausedReason}</p>}
          {s && (
            <>
              <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                {(
                  [
                    ['Antre', s.counts.QUEUED],
                    ['Terkirim', s.counts.SENT],
                    ['Gagal', s.counts.FAILED],
                    ['Dilewati', s.counts.SKIPPED],
                  ] as const
                ).map(([label, n]) => (
                  <div key={label}>
                    <dt className="text-ink-soft">{label}</dt>
                    <dd className="display-numeral text-2xl">{n}</dd>
                  </div>
                ))}
              </dl>
              <p className="mt-2 text-sm text-ink-soft">
                Hari ini: {s.sentToday} dari {s.allowedToday} pesan yang diizinkan.
                {queued > 0 && ` Antrean ini butuh sekitar ${s.estimatedDays} hari.`}
              </p>
            </>
          )}
          <div className="mt-4 flex flex-wrap gap-2">
            {s?.state === 'running' ? (
              <Button variant="secondary" size="sm" onClick={() => control.mutate('pause')} disabled={busy}>
                <Pause className="h-4 w-4" aria-hidden="true" /> Jeda
              </Button>
            ) : (
              <Button size="sm" onClick={() => control.mutate('start')} disabled={busy || !s?.configured || queued === 0}>
                <Play className="h-4 w-4" aria-hidden="true" /> {s?.state === 'paused' ? 'Lanjutkan' : 'Mulai kirim'}
              </Button>
            )}
            {(s?.counts.FAILED ?? 0) > 0 && (
              <Button variant="secondary" size="sm" onClick={() => retry.mutate()} disabled={retry.isPending}>
                <RotateCcw className="h-4 w-4" aria-hidden="true" /> Ulangi yang gagal
              </Button>
            )}
            {queued > 0 && (
              <Button variant="danger" size="sm" onClick={() => window.confirm(`Batalkan ${queued} pesan yang masih antre? Yang sudah terkirim tidak berubah.`) && control.mutate('cancel')} disabled={busy}>
                <Trash2 className="h-4 w-4" aria-hidden="true" /> Batalkan antrean
              </Button>
            )}
          </div>
          {!s?.configured && s && <p className="mt-3 text-sm text-ink-soft">Isi koneksi Evolution API di bawah dulu.</p>}
          {s && s.recent.length > 0 && (
            <ul className="mt-4 divide-y divide-line text-sm" aria-label="Pesan terakhir">
              {s.recent.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-1.5">
                  <span className="min-w-0 break-words">{r.guestName}</span>
                  <span className="flex items-center gap-2">
                    {r.error && <span className="text-xs text-ink-soft">{r.error}</span>}
                    <Chip tone={r.status === 'SENT' ? 'ok' : r.status === 'FAILED' ? 'no' : 'neutral'}>{{ SENT: 'Terkirim', FAILED: 'Gagal', SKIPPED: 'Dilewati', QUEUED: 'Antre' }[r.status]}</Chip>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Masukkan ke antrean" className="rounded-md border border-line p-4">
          <h3 className="font-semibold">Masukkan ke antrean</h3>
          <p className="mt-1 text-sm text-ink-soft">
            Memakai isi pesan dari "Atur pesan". Tamu yang ditandai di daftar akan dikirimi; kalau tidak ada yang ditandai, semua tamu yang belum terkirim dan punya nomor. Setiap tamu yang berhasil dikirimi otomatis ditandai terkirim.
          </p>
          <Button className="mt-3" variant="secondary" onClick={() => enqueue.mutate()} loading={enqueue.isPending}>
            Masukkan ke antrean
          </Button>
        </section>

        {settings.data && <ConnectionForm settings={settings.data} onSaved={refresh} />}
      </div>
    </Modal>
  );
};

const ConnectionForm: React.FC<{ settings: WhatsappSettings; onSaved: () => void }> = ({ settings, onSaved }) => {
  const client = useQueryClient();
  const notify = useToast();
  const [form, setForm] = useState<WhatsappSettings>(settings);
  const [apiKey, setApiKey] = useState('');
  useEffect(() => setForm(settings), [settings]);
  const set = <K extends keyof WhatsappSettings>(key: K, value: WhatsappSettings[K]) => setForm((f) => ({ ...f, [key]: value }));
  const num = (key: 'minDelaySec' | 'maxDelaySec' | 'batchSize' | 'batchPauseMin' | 'dailyLimit' | 'startHour' | 'endHour') => ({
    type: 'number' as const,
    inputMode: 'numeric' as const,
    value: form[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(key, Number(e.target.value)),
  });

  const save = useMutation({
    mutationFn: (): Promise<WhatsappSettings> => {
      const { hasApiKey: _has, ...rest } = form;
      const input: WhatsappSettingsInput = { ...rest, ...(apiKey.trim() ? { apiKey: apiKey.trim() } : {}) };
      return cmsApi.whatsapp.saveSettings(input);
    },
    onSuccess: (saved) => {
      client.setQueryData(queryKeys.cms.whatsappSettings, saved);
      setApiKey('');
      notify('Pengaturan WhatsApp tersimpan.');
      onSaved();
    },
    onError: (e: Error) => notify(e.message, 'error'),
  });
  const test = useMutation({
    mutationFn: async () => {
      await save.mutateAsync();
      return cmsApi.whatsapp.test();
    },
    onSuccess: (r) => notify(r.connected ? 'WhatsApp tersambung.' : `Instance ada, tetapi WhatsApp belum tersambung (status: ${r.state}).`, r.connected ? 'success' : 'error'),
    onError: (e: Error) => notify(e.message, 'error'),
  });

  return (
    <details className="rounded-md border border-line p-4" open={!settings.hasApiKey}>
      <summary className="cursor-pointer font-semibold">Koneksi dan pengaman</summary>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Field label="Alamat Evolution API" hint="Contoh: https://evo.domainanda.com">
          {(p) => <Input {...p} value={form.baseUrl} onChange={(e) => set('baseUrl', e.target.value)} placeholder="https://" autoComplete="off" />}
        </Field>
        <Field label="Nama instance">
          {(p) => <Input {...p} value={form.instance} onChange={(e) => set('instance', e.target.value)} autoComplete="off" />}
        </Field>
        <Field label="API key" hint={settings.hasApiKey ? 'Sudah tersimpan. Kosongkan kalau tidak mau mengganti.' : 'Disimpan di server, tidak ditampilkan lagi.'}>
          {(p) => <Input {...p} type="password" value={apiKey} onChange={(e) => setApiKey(e.target.value)} autoComplete="new-password" placeholder={settings.hasApiKey ? '••••••••' : ''} />}
        </Field>
        <div className="flex items-end">
          <Button variant="secondary" onClick={() => test.mutate()} loading={test.isPending}>
            Simpan dan uji koneksi
          </Button>
        </div>
      </div>

      <h4 className="mt-6 font-semibold">Jeda dan batas</h4>
      <div className="mt-3 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <Field label="Jeda terpendek (detik)" hint="Paling cepat 20.">{(p) => <Input {...p} {...num('minDelaySec')} min={20} />}</Field>
        <Field label="Jeda terlama (detik)">{(p) => <Input {...p} {...num('maxDelaySec')} min={20} />}</Field>
        <Field label="Istirahat tiap … pesan">{(p) => <Input {...p} {...num('batchSize')} min={1} max={50} />}</Field>
        <Field label="Lama istirahat (menit)">{(p) => <Input {...p} {...num('batchPauseMin')} min={3} max={180} />}</Field>
        <Field label="Batas per hari" hint="Paling banyak 150.">{(p) => <Input {...p} {...num('dailyLimit')} min={1} max={150} />}</Field>
        <div />
        <Field label="Mulai kirim (jam WIB)">{(p) => <Input {...p} {...num('startHour')} min={0} max={23} />}</Field>
        <Field label="Berhenti kirim (jam WIB)">{(p) => <Input {...p} {...num('endHour')} min={1} max={24} />}</Field>
      </div>
      <Checkbox
        className="mt-2"
        label="Pemanasan: mulai dari 15 pesan per hari"
        description="Batas harian naik 10 pesan tiap hari sampai mencapai batas di atas. Sangat disarankan untuk nomor yang belum biasa mengirim banyak."
        checked={form.warmup}
        onChange={(e) => set('warmup', e.target.checked)}
      />
      <Checkbox
        label="Periksa dulu apakah nomor terdaftar di WhatsApp"
        description="Nomor yang tidak terdaftar dilewati, karena mengirim ke nomor mati menaikkan risiko blokir."
        checked={form.checkNumbers}
        onChange={(e) => set('checkNumbers', e.target.checked)}
      />
      <Button className="mt-3" onClick={() => save.mutate()} loading={save.isPending}>
        Simpan pengaturan
      </Button>
    </details>
  );
};
