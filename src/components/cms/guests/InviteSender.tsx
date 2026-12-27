import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../ui/Button.js';
import { Field, Textarea } from '../../ui/Field.js';
import { Modal } from '../../ui/Modal.js';
import {
  DEFAULT_TEMPLATES,
  PLACEHOLDER_HELP,
  type CoupleInfo,
  loadTemplate,
  renderInvite,
  saveTemplate,
  whatsappLink,
  whatsappNumber,
  type MessageKind,
} from '../../../lib/inviteMessage.js';
import type { InvitedGuest } from '@shared/types';

/** Wording of the WhatsApp messages (the invitation), saved on this device, with a live preview for a sample guest. */
export const InviteTemplateModal: React.FC<{
  open: boolean;
  onClose: () => void;
  couple: CoupleInfo;
  sample?: InvitedGuest;
  /** Which message to edit first. */
  initialKind?: MessageKind;
  onSaved: (kind: MessageKind, text: string) => void;
}> = ({ open, onClose, couple, sample, initialKind = 'invite', onSaved }) => {
  const [kind, setKind] = useState<MessageKind>(initialKind);
  const [text, setText] = useState(() => loadTemplate(initialKind));
  useEffect(() => {
    if (!open) return;
    setKind(initialKind);
    setText(loadTemplate(initialKind));
  }, [open, initialKind]);
  const area = useRef<HTMLTextAreaElement>(null);
  const insert = (token: string) => {
    const el = area.current;
    const at = el ? [el.selectionStart, el.selectionEnd] : [text.length, text.length];
    setText(text.slice(0, at[0]) + token + text.slice(at[1]));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(at[0] + token.length, at[0] + token.length);
    });
  };
  const preview = renderInvite(text, sample ?? { name: 'Budi Santoso', slug: 'A7K9' }, couple);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pesan WhatsApp"
      description="Dipakai tombol Kirim WhatsApp dan Salin pesan. Tersimpan di perangkat ini."
      size="lg"
      footer={
        <>
          <Button variant="ghost" onClick={() => setText(DEFAULT_TEMPLATES[kind])}>
            Kembalikan bawaan
          </Button>
          <Button
            onClick={() => {
              saveTemplate(kind, text);
              onSaved(kind, text);
              onClose();
            }}
            disabled={!text.includes('{link}')}
          >
            Simpan pesan
          </Button>
        </>
      }
    >
      <div>
        <Field label="Isi pesan" hint="Penanda {link} wajib ada. Gunakan *tebal* untuk huruf tebal di WhatsApp.">
          {(p) => <Textarea {...p} ref={area} rows={9} value={text} onChange={(e) => setText(e.target.value)} />}
        </Field>
      </div>
      <p className="mt-3 text-sm font-semibold">Penanda yang diganti otomatis</p>
      <p className="text-sm text-ink-soft">Ketuk untuk menyisipkan di posisi kursor.</p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {PLACEHOLDER_HELP.map((ph) => (
          <li key={ph.token}>
            <button
              type="button"
              title={ph.detail}
              onClick={() => insert(ph.token)}
              className="min-h-9 rounded-full border border-field bg-card px-3 font-mono text-[12px] hover:bg-paper-2"
            >
              {ph.token}
            </button>
          </li>
        ))}
      </ul>
      <p className="mt-4 text-sm font-semibold">Contoh untuk {sample?.name ?? 'Budi Santoso'}</p>
      <pre className="mt-1.5 max-h-60 overflow-auto rounded-sm bg-paper-2 p-3 text-sm whitespace-pre-wrap break-words">{preview}</pre>
    </Modal>
  );
};

export interface QueueJob {
  kind: MessageKind;
  title: string;
  guests: InvitedGuest[];
}

/**
 * Sends messages one after another. Browsers allow only one WhatsApp tab per tap, so the queue
 * walks through the guests: tap "Buka WhatsApp", press send there, come back and the next guest is ready.
 * The queue skips guests already marked as sent and guests without a WhatsApp number.
 */
export const InviteQueueModal: React.FC<{
  open: boolean;
  onClose: () => void;
  job: QueueJob | null;
  couple: CoupleInfo;
  /** The message was opened in WhatsApp for this guest. */
  onSent: (kind: MessageKind, id: string) => void;
}> = ({ open, onClose, job, couple, onSent }) => {
  // Fixed when the dialog opens, so marking one guest as sent does not reshuffle the queue.
  const [queue, setQueue] = useState<InvitedGuest[]>([]);
  const [noPhone, setNoPhone] = useState(0);
  const [index, setIndex] = useState(0);
  const [template, setTemplate] = useState('');
  useEffect(() => {
    if (!open || !job) return;
    let missing = 0;
    const ready = job.guests.filter((g) => {
      if (g.invitationSent) return false;
      if (!whatsappNumber(g.phone)) return missing++, false;
      return true;
    });
    setQueue(ready);
    setNoPhone(missing);
    setIndex(0);
    setTemplate(loadTemplate(job.kind));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const current = queue[index];
  const link = useMemo(() => (current ? whatsappLink(current.phone, renderInvite(template, current, couple)) : null), [current, template, couple]);
  const next = () => setIndex((i) => i + 1);
  const skippedNote = noPhone ? `${noPhone} tamu tanpa nomor WhatsApp dilewati` : '';

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={job?.title ?? 'Kirim pesan berurutan'}
      description={queue.length ? `Tamu ${Math.min(index + 1, queue.length)} dari ${queue.length}.${skippedNote ? ` ${skippedNote}.` : ''}` : undefined}
      footer={
        <Button variant="ghost" onClick={onClose}>
          Selesai
        </Button>
      }
    >
      {queue.length === 0 ? (
        <p className="text-[15px] text-ink-soft">
          Tidak ada tamu yang bisa dikirimi sekarang.{skippedNote ? ` ${skippedNote}.` : ''}{' '}
          Isi nomor di data tamu, atau ubah status Terkirim.
        </p>
      ) : !current ? (
        <p className="text-[15px]">Semua {queue.length} pesan sudah diproses. Terima kasih!</p>
      ) : (
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-paper-2" role="progressbar" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={index}>
            <div className="h-full bg-primary transition-all" style={{ width: `${(index / queue.length) * 100}%` }} />
          </div>
          <p className="mt-5 text-lg font-semibold break-words">{current.name}</p>
          <p className="text-sm text-ink-soft">
            {current.phone} · kode {current.slug}
          </p>
          <pre className="mt-3 max-h-52 overflow-auto rounded-sm bg-paper-2 p-3 text-sm whitespace-pre-wrap break-words">
            {renderInvite(template, current, couple)}
          </pre>
          <div className="mt-5 flex flex-wrap gap-2">
            <a
              href={link ?? '#'}
              target="_blank"
              rel="noreferrer"
              onClick={() => {
                onSent(job!.kind, current.id);
                next();
              }}
              className="inline-flex min-h-11 items-center rounded-sm bg-primary px-4 text-[15px] font-semibold text-on-primary hover:bg-primary-hover"
            >
              Buka WhatsApp dan tandai terkirim
            </a>
            <Button variant="secondary" onClick={next}>
              Lewati tamu ini
            </Button>
          </div>
        </div>
      )}
    </Modal>
  );
};
