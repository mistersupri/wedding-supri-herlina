import { readLocal, writeLocal } from './guestSession.js';
import { guestInvitationUrl } from './format.js';

const TEMPLATE_KEY = 'wedding_cms_invite_template';

export const DEFAULT_INVITE_TEMPLATE =
  'Kepada Yth. Bapak/Ibu/Saudara/i *{nama}*\n\n' +
  'Tanpa mengurangi rasa hormat, kami {mempelai} mengundang Anda untuk hadir di acara pernikahan kami.\n\n' +
  'Undangan pribadi Anda:\n{link}\n\nKode undangan: *{kode}*\n\nTerima kasih atas doa dan kehadirannya.';

/** The message the couple sends over WhatsApp: the invitation with the guest's personal link. */
export type MessageKind = 'invite';

export const MESSAGE_KINDS: { id: MessageKind; label: string; detail: string }[] = [
  { id: 'invite', label: 'Undangan', detail: 'Pesan pertama berisi tautan pribadi.' },
];

export const DEFAULT_TEMPLATES: Record<MessageKind, string> = {
  invite: DEFAULT_INVITE_TEMPLATE,
};

const KEYS: Record<MessageKind, string> = {
  invite: TEMPLATE_KEY,
};

export const loadTemplate = (kind: MessageKind) => {
  const saved = readLocal<string>(KEYS[kind], '');
  return saved.trim() ? saved : DEFAULT_TEMPLATES[kind];
};
export const saveTemplate = (kind: MessageKind, template: string) => writeLocal(KEYS[kind], template);

/** The couple as the message templates see them. */
export interface CoupleInfo {
  groomName: string;
  brideName: string;
  groomShortName: string;
  brideShortName: string;
}

/** Placeholders, with what each one becomes. */
export const PLACEHOLDER_HELP: { token: string; detail: string }[] = [
  { token: '{nama}', detail: 'Nama tamu' },
  { token: '{kode}', detail: 'Kode undangan tamu' },
  { token: '{link}', detail: 'Tautan undangan pribadi (wajib)' },
  { token: '{panggilan_mempelai}', detail: 'Nama panggilan berdua, mis. Arya & Nadhira' },
  { token: '{lengkap_mempelai}', detail: 'Nama lengkap berdua' },
  { token: '{panggilan_mempelai_pria}', detail: 'Nama panggilan mempelai pria' },
  { token: '{panggilan_mempelai_wanita}', detail: 'Nama panggilan mempelai wanita' },
  { token: '{lengkap_mempelai_pria}', detail: 'Nama lengkap mempelai pria' },
  { token: '{lengkap_mempelai_wanita}', detail: 'Nama lengkap mempelai wanita' },
  { token: '{mempelai}', detail: 'Sama dengan {panggilan_mempelai}' },
];
export const INVITE_PLACEHOLDERS = PLACEHOLDER_HELP.map((p) => p.token);

export const loadInviteTemplate = () => {
  const saved = readLocal<string>(TEMPLATE_KEY, '');
  return saved.trim() ? saved : DEFAULT_INVITE_TEMPLATE;
};
export const saveInviteTemplate = (template: string) => writeLocal(TEMPLATE_KEY, template);

/** Fills the template for one guest. `couple` can also be the short "Arya & Nadhira" text, used for {mempelai} alone. */
export function renderInvite(template: string, guest: { name: string; slug: string }, couple: CoupleInfo | string) {
  const c: CoupleInfo =
    typeof couple === 'string' ? { groomName: couple, brideName: '', groomShortName: couple, brideShortName: '' } : couple;
  const both = (a: string, b: string) => (typeof couple === 'string' ? couple : [a, b].filter(Boolean).join(' & '));
  const values: Record<string, string> = {
    '{nama}': guest.name,
    '{kode}': guest.slug,
    '{link}': guestInvitationUrl(guest),
    '{mempelai}': both(c.groomShortName, c.brideShortName),
    '{panggilan_mempelai}': both(c.groomShortName, c.brideShortName),
    '{lengkap_mempelai}': both(c.groomName, c.brideName),
    '{panggilan_mempelai_pria}': c.groomShortName,
    '{panggilan_mempelai_wanita}': c.brideShortName,
    '{lengkap_mempelai_pria}': c.groomName,
    '{lengkap_mempelai_wanita}': c.brideName,
  };
  return template.replace(/\{[a-z_]+\}/g, (token) => values[token] ?? token);
}

/** Indonesian mobile number in international form without "+", or '' when it cannot be a phone number. */
export function whatsappNumber(raw: string | undefined) {
  let digits = (raw || '').replace(/[^0-9]/g, '');
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  else if (digits.startsWith('8')) digits = `62${digits}`;
  return digits.length >= 9 && digits.length <= 15 ? digits : '';
}

export const whatsappLink = (phone: string | undefined, message: string) => {
  const number = whatsappNumber(phone);
  return number ? `https://wa.me/${number}?text=${encodeURIComponent(message)}` : null;
};
