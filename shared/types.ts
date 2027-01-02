export type AttendanceStatus = 'HADIR' | 'TIDAK_HADIR' | 'RAGU';

export type GalleryCategory = 'PREWEDDING' | 'MOMENTS' | 'ENGAGEMENT' | 'CEREMONY';

/** Colour presets, each named after a batik dye tradition (see DESIGN.md). */
export type ThemePreset = 'sogan' | 'wedel' | 'gadung' | 'jambon';

/** Whole-page invitation designs. Colour presets apply to the nusantara template only. */
export type TemplateId = 'nusantara' | 'gulungan' | 'bilik' | 'cozy' | 'layar';

export type MediaType = 'IMAGE' | 'VIDEO';

export type UploadCategory = 'hero' | 'gallery' | 'couples' | 'moments' | 'voice' | 'general';

export interface GiftAccount {
  id: string;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  isQris?: boolean;
  qrisImageUrl?: string;
}

export interface LoveStoryItem {
  id: string;
  year: string;
  title: string;
  description: string;
  photoUrl?: string;
}

export interface WeddingEvent {
  id: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  venueName: string;
  address: string;
  mapsUrl: string;
  mapsEmbedUrl?: string;
  dressCode?: string;
  notes?: string;
  orderIndex: number;
}

export interface GalleryPhoto {
  id: string;
  title: string;
  url: string;
  caption?: string;
  category: GalleryCategory;
  orderIndex: number;
  mediaType?: MediaType;
  thumbnailUrl?: string;
}

export interface GuestWish {
  id: string;
  guestName: string;
  relationship: string;
  attendanceStatus: AttendanceStatus;
  numberOfGuests: number;
  message: string;
  reply?: string | null;
  isHidden: boolean;
  createdAt: string;
  voiceUrl?: string | null;
}

export interface RSVPStats {
  totalWishes: number;
  attendingCount: number;
  declinedCount: number;
  tentativeCount: number;
  totalGuestSeats: number;
}

export interface CoupleProfile {
  groomName: string;
  groomShortName: string;
  groomParents: string;
  groomInstagram?: string;
  groomPhoto: string;
  brideName: string;
  brideShortName: string;
  brideParents: string;
  brideInstagram?: string;
  bridePhoto: string;
  heroImage: string;
  heroVideoUrl?: string;
  heroMediaType?: MediaType;
  /** Photos and videos played in order on the opening screen of templates that support a sequence. */
  heroSlides?: HeroSlide[];
  /** The couple's own wording for texts a template would otherwise write itself. */
  texts?: TemplateTexts;
  quoteText: string;
  quoteSource: string;
}

export interface HeroSlide {
  type: MediaType;
  url: string;
  /** Still image shown while a video loads. */
  poster?: string;
}

export const TEXT_KEYS = ['greetingTitle', 'greetingBody', 'closing', 'letter', 'credits', 'receiptNote'] as const;
export type TextKey = (typeof TEXT_KEYS)[number];
/** Every field is optional: a blank one means "use the template's own wording". */
export type TemplateTexts = Partial<Record<TextKey, string>>;

export interface ThemeSettings {
  templateId: TemplateId;
  themeColor: ThemePreset;
  musicUrl: string;
  musicTitle: string;
  weddingDate: string;
  countdownTarget: string;
  /** Photo behind the countdown (Layar Perak). Blank: the template's own background. */
  countdownImage?: string;
  /** Picture in the link preview of chat apps. Blank: the cover photo, else a portrait. */
  shareImage?: string;
  /** Each guest's invitation opens on one device only. */
  singleDevice?: boolean;
  whatsappNumber: string;
  whatsappTemplate: string;
}

/** The invitation record as stored, without the collections joined in for the public page. */
export interface InvitationRecord extends CoupleProfile, ThemeSettings {
  id: string;
  giftInfo: GiftAccount[];
  loveStories: LoveStoryItem[];
}

export interface InvitationData extends InvitationRecord {
  events: WeddingEvent[];
  gallery: GalleryPhoto[];
  stats?: RSVPStats;
  /** Enough of the camera rules for templates to decide whether to show the camera link. */
  photoMoments?: { access: MomentAccess; cameraOpen: boolean; requireCheckIn: boolean };
  /** Whether guests may confirm their own attendance, and whether that needs them to be at the venue. */
  attendance?: { selfCheckIn: boolean; verifyLocation: boolean };
}

/** The couple's rules for guests confirming their own attendance (CMS > Meja penerima tamu). */
export interface AttendanceSettings {
  selfCheckIn: boolean;
  /** Require the guest's phone to be within `radiusMeters` of the venue. On by default. */
  verifyLocation: boolean;
  venueLat: number | null;
  venueLng: number | null;
  radiusMeters: number;
}

export type CMSCoupleData = CoupleProfile;
export type CMSThemeData = ThemeSettings;

export interface AdminUser {
  id: string;
  username: string;
  email: string;
  name: string;
  role: 'SUPERADMIN' | 'ADMIN';
  createdAt: string;
}

/** Whose guest: the groom's (pria), the bride's (wanita), or not set. */
export type GuestSide = 'GROOM' | 'BRIDE' | '';

export interface InvitedGuest {
  id: string;
  name: string;
  /** Unique 4-character access code, e.g. "A7K9". */
  slug: string;
  phone?: string;
  instagram?: string;
  category: string;
  side?: GuestSide;
  /** Seats allocated to this invitation. */
  pax: number;
  tableNumber?: string;
  /** Institution / company the guest comes from. */
  organization?: string;
  customNote?: string;
  invitationSent?: boolean;
  invitationSentAt?: string | null;
  /** First and latest time the guest opened the cover of their invitation; null while it is still unopened. */
  firstOpenedAt?: string | null;
  lastOpenedAt?: string | null;
  /** How many separate visits opened the cover. */
  openCount?: number;
  /** Whether the invitation is tied to a device (single-device rule). Only in the CMS list. */
  deviceBound?: boolean;
  /** The guest's RSVP answer from the guest book, or null when they have not answered. Only in the CMS list. */
  rsvp?: AttendanceStatus | null;
  isCheckedIn: boolean;
  checkInTime?: string | null;
  checkInMethod?: 'QR_SCAN' | 'MANUAL' | 'SELF' | null;
  actualPax?: number | null;
  souvenirGiven?: boolean;
  createdAt: string;
  updatedAt: string;
}

/** The subset of an invited guest that the public verification endpoints expose. */
export type PublicGuest = Pick<InvitedGuest, 'id' | 'name' | 'slug' | 'category' | 'pax' | 'tableNumber' | 'isCheckedIn' | 'checkInTime'>;

export interface GuestAccessVerification {
  isValid: boolean;
  guest: PublicGuest | null;
  message?: string;
  /** The server could not be reached, so the code was neither accepted nor refused. */
  offline?: boolean;
  /** The server itself answered about this code (accepted or refused). False for errors, rate limits, and no signal. */
  answered?: boolean;
  /** The single-device rule refused this code: the invitation is tied to another device. */
  deviceLocked?: boolean;
}

export interface PhotoMoment {
  id: string;
  guestName: string;
  guestSlug?: string;
  /** Feed-sized copy. */
  photoUrl: string;
  /** Full-resolution copy for download; falls back to photoUrl. */
  originalUrl?: string;
  caption?: string;
  look?: string;
  /** Frames of the guest's quota this picture used (a collage uses 2 to 4). */
  frames?: number;
  /** False while waiting for the couple's review. */
  approved?: boolean;
  /** The guest kept it private: only they and the couple can see it. */
  isPrivate?: boolean;
  createdAt: string;
  likesCount?: number;
  reactions?: Record<string, number>;
  commentsCount?: number;
}

export interface PhotoComment {
  id: string;
  momentId: string;
  guestName: string;
  guestSlug?: string;
  text: string;
  createdAt: string;
}

/** Who may use the guest camera: only invited guests (by code), or anyone who types a name. */
export type MomentAccess = 'INVITED' | 'ANYONE';
export type MomentVisibility = 'ALL' | 'OWN';
export type MomentDownload = 'NONE' | 'OWN' | 'ALL';

/** The couple's rules for the guest camera (CMS > Photo Moments). */
export interface CameraSettings {
  access: MomentAccess;
  /** Invited guests must be checked in first. Off by default. */
  requireCheckIn: boolean;
  framesPerGuest: number;
  cameraOpen: boolean;
  moderation: boolean;
  visibility: MomentVisibility;
  download: MomentDownload;
  /** Film look ids guests may use; empty means all. */
  enabledLooks: string[];
  defaultLook: string;
  screenEnabled: boolean;
}

/** Everything the guest camera needs before it opens. */
export interface CameraConfig {
  settings: CameraSettings;
  frame: PhotoFrameConfig;
}

/** Who is taking or commenting on a photo: an invited guest (slug) or, when allowed, just a name. */
export interface MomentIdentity {
  name: string;
  slug?: string;
}

export interface PhotoFrameConfig {
  enabled: boolean;
  frameOverlayUrl: string;
  frameName?: string;
  allowGuestToggle?: boolean;
  /** Put the guest's photo in front of the frame (a solid frame picture), inside `photoInset`, instead of the frame over the photo. */
  photoInFront?: boolean;
  /** Margins of the photo area when it is in front: percent of the frame's width (left, right) and height (top, bottom). */
  photoInset?: PhotoInset;
  /** With the frame over the photo: use `photoInset` as the photo's place instead of filling the whole picture. */
  photoManualArea?: boolean;
  /** Border around each photo, in px on a 1080 px wide picture (0 = none). */
  photoBorder?: number;
  photoBorderColor?: string;
  /** Gap between the photos of a collage, in px on a 1080 px wide picture. */
  photoGap?: number;
}

export interface PhotoInset {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface PresensiStats {
  totalInvited: number;
  totalPaxAllocated: number;
  totalCheckedIn: number;
  totalActualPax: number;
  totalRemaining: number;
  totalSouvenirsGiven: number;
}

export interface PresensiCheckInPayload {
  guestId?: string;
  slug?: string;
  actualPax?: number;
  souvenirGiven?: boolean;
  method?: 'QR_SCAN' | 'MANUAL';
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  expiresIn?: number;
  user: AdminUser;
}

export interface CMSStatsData {
  stats: RSVPStats;
  counts: {
    eventsCount: number;
    galleryCount: number;
    storiesCount: number;
    giftsCount: number;
  };
  recentGuests: GuestWish[];
  /** Guest photos waiting for the couple's review. */
  pendingMoments: number;
}

export interface CMSGeneralData {
  invitationId: string;
  weddingDate: string;
  groomShortName: string;
  brideShortName: string;
  adminProfile?: AdminUser;
}

/** Filters and paging for the CMS guest list. `page` is 1-based. */
export interface GuestListQuery {
  page?: number;
  pageSize?: number;
  search?: string;
  category?: string;
  side?: 'ALL' | 'GROOM' | 'BRIDE' | 'NONE';
  sent?: 'ALL' | 'SENT' | 'UNSENT';
  attendance?: 'ALL' | 'CHECKED_IN' | 'NOT_CHECKED_IN';
  /** Whether the guest has opened the invitation. */
  opened?: 'ALL' | 'OPENED' | 'UNOPENED';
  /** Whether the guest answered the RSVP in the guest book. */
  rsvp?: 'ALL' | 'REPLIED' | 'NOT_REPLIED';
  sort?: 'NAME' | 'NEWEST' | 'CODE' | 'CATEGORY';
}

export interface GuestListPage {
  data: InvitedGuest[];
  /** Guests matching the filters, across all pages. */
  total: number;
  page: number;
  pageSize: number;
  /** Ids of every guest matching the filters, so "select all N" works across pages. */
  ids: string[];
  /** Categories in use, for the filter list. */
  categories: string[];
  sentCount: number;
  /** Guests who opened the invitation, across the whole list. */
  openedCount: number;
  stats: PresensiStats;
}

export type GuestBulkAction =
  | { action: 'delete' }
  | { action: 'sent'; value: boolean }
  | { action: 'category'; value: string }
  | { action: 'pax'; value: number }
  | { action: 'side'; value: GuestSide }
  | { action: 'table'; value: string }
  /** Back to "not opened yet": the open times and count are cleared. */
  | { action: 'unopened' }
  /** Frees the device the invitation was tied to, so the next device to open it takes its place. */
  | { action: 'resetDevice' };

export type InvitedGuestInput = Partial<
  Pick<InvitedGuest, 'slug' | 'phone' | 'instagram' | 'category' | 'side' | 'pax' | 'tableNumber' | 'organization' | 'customNote' | 'invitationSent'>
> & { name: string };

/** Automatic WhatsApp sending (Evolution API). The API key itself never leaves the server. */
export interface WhatsappSettings {
  baseUrl: string;
  instance: string;
  hasApiKey: boolean;
  minDelaySec: number;
  maxDelaySec: number;
  batchSize: number;
  batchPauseMin: number;
  dailyLimit: number;
  warmup: boolean;
  startHour: number;
  endHour: number;
  checkNumbers: boolean;
}

export type WhatsappSettingsInput = Partial<Omit<WhatsappSettings, 'hasApiKey'>> & { apiKey?: string; clearApiKey?: boolean };

export type WhatsappItemStatus = 'QUEUED' | 'SENT' | 'FAILED' | 'SKIPPED';

export interface WhatsappStatus {
  configured: boolean;
  state: 'idle' | 'running' | 'paused';
  pausedReason: string;
  counts: Record<WhatsappItemStatus, number>;
  sentToday: number;
  /** Messages allowed today (the daily limit, or less during warm-up). */
  allowedToday: number;
  nextSendAt: string | null;
  /** Rough days still needed for the queue at the current pacing. */
  estimatedDays: number;
  /** Latest handled messages, newest first. */
  recent: { id: string; guestName: string; status: WhatsappItemStatus; error: string; at: string }[];
}

export interface WhatsappEnqueueResult {
  queued: number;
  alreadyQueued: number;
  noPhone: number;
}

/** A guest category as the couple manages it. The token is the secret of the category's shared link. */
export interface GuestCategoryInfo {
  id: string;
  name: string;
  token: string;
  guestCount: number;
}

/** What a category link shows a visitor: the category and the names to pick from. */
export interface CategoryLinkInfo {
  name: string;
  guests: { id: string; name: string }[];
}
