import { useQuery } from '@tanstack/react-query';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { coupleNames } from '../../lib/format.js';
import { publicApi } from '../../lib/api.js';
import { warmImages, warmMedia } from '../../offline/register.js';
import { startWishQueue } from '../../offline/wishQueue.instance.js';
import { queryKeys } from '../../lib/queryKeys.js';
import { useAuth } from '../../context/AuthContext.js';
import { CategoryPicker } from '../../components/wedding/CategoryPicker.js';
import { GuestPassModal } from '../../components/wedding/GuestPassModal.js';
import { useGuestAccess } from './hooks/useGuestAccess.js';
import { fadeVolume } from '../../lib/fadeVolume.js';
import type { AttendanceStatus, GuestAccessVerification, InvitationData, PublicGuest } from '@shared/types';

export type RsvpSummary = { attendance: AttendanceStatus; pax: number };

interface InvitationContextValue {
  invitation: InvitationData;
  /** "Arya & Nadhira" */
  names: string;
  guest: PublicGuest | null;
  isCheckingGuest: boolean;
  displayName: string;
  unlock: (code: string) => Promise<GuestAccessVerification>;
  /** The cover has been opened. Templates show their body (and music starts) after this. */
  isOpen: boolean;
  open: () => void;
  showPass: (rsvp?: RsvpSummary | null) => void;
  /** The guest camera page, when the couple's rule lets this visitor in. */
  photoMomentsHref?: string;
  isAdmin: boolean;
  music: {
    available: boolean;
    /** The music is sounding right now (off while it is held back, paused, or not started yet). */
    playing: boolean;
    /** The guest wants sound: true from the opening tap until they pause the music. Held-back music is wanted but not playing yet. */
    wanted: boolean;
    title: string;
    toggle: () => void;
    /** Move the music's volume (0 to 1) over `ms`. */
    fadeTo: (level: number, ms?: number) => void;
    /**
     * Hold the music back while something else (a cover video) has the floor. Held, the music is not playing at all,
     * but still counts as "on" for the guest. Released, it starts (the first time from 0:00, later where it was) and fades in.
     */
    hold: (on: boolean, ms?: number) => void;
  };
}

/** The camera link, shown only to guests the couple's rule lets in (invited guests, checked in when required, or anyone). */
function cameraHref(invitation: InvitationData, guest: PublicGuest | null) {
  const rule = invitation.photoMoments;
  if (rule && !rule.cameraOpen) return undefined;
  const access = rule?.access ?? 'INVITED';
  // A guest who still has to check in is sent to the camera page too when they can do it there from their phone.
  const canCheckInHere = Boolean(invitation.attendance?.selfCheckIn);
  if (guest && (!rule?.requireCheckIn || guest.isCheckedIn || canCheckInHere)) {
    return `/photo-moments?c=${guest.slug}&to=${encodeURIComponent(guest.name)}`;
  }
  return access === 'ANYONE' ? '/photo-moments' : undefined;
}

const InvitationContext = createContext<InvitationContextValue | null>(null);

export function useInvitation() {
  const ctx = useContext(InvitationContext);
  if (!ctx) throw new Error('useInvitation must be used inside <InvitationProvider>.');
  return ctx;
}

/** Same as useInvitation, for parts that only render once a guest is verified. */
export function useVerifiedGuest() {
  const { guest } = useInvitation();
  if (!guest) throw new Error('useVerifiedGuest needs a verified guest.');
  return guest;
}

/** Shown instead of the invitation when it is tied to another device (single-device rule). */
const DeviceLocked: React.FC<{ names: string; message: string }> = ({ names, message }) => (
  <main className="flex min-h-dvh items-center justify-center bg-[#f4ecde] px-6 py-10 text-[#3b2e25]">
    <div className="w-full max-w-md rounded-md bg-white/70 p-7 text-center shadow">
      <p className="text-sm font-semibold tracking-wide">Undangan pernikahan {names}</p>
      <h1 className="mt-2 font-display text-2xl leading-tight">Undangan ini sudah dibuka di perangkat lain</h1>
      <p className="mt-3 text-[15px] leading-relaxed">{message || 'Undangan pribadi ini hanya bisa dibuka di satu perangkat. Hubungi mempelai agar bisa dibuka di perangkat ini.'}</p>
    </div>
  </main>
);

/**
 * Everything a template needs to render one invitation: the data, who is reading,
 * the cover state, the guest pass and background music. Templates only read from here.
 */
export const InvitationProvider: React.FC<{ invitation: InvitationData; children: React.ReactNode }> = ({ invitation: publicInvitation, children }) => {
  const { isAuthenticated } = useAuth();
  const access = useGuestAccess();
  const [isOpen, setIsOpen] = useState(false);
  const [pass, setPass] = useState<{ open: boolean; rsvp: RsvpSummary | null }>({ open: false, rsvp: null });
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [wanted, setWanted] = useState(false);
  const heldRef = useRef(false);
  const wantRef = useRef(false);
  /** The held music has been let go at least once: before that, holding it also keeps it at 0:00. */
  const releasedRef = useRef(false);
  wantRef.current = wanted;
  const { guest } = access;

  // The public payload leaves out addresses and gift accounts; a verified guest fetches them separately.
  const details = useQuery({
    queryKey: queryKeys.guestDetails(guest?.slug ?? ''),
    queryFn: () => publicApi.guestDetails(guest!.slug),
    enabled: Boolean(guest),
    staleTime: 5 * 60_000,
  });
  const invitation = useMemo<InvitationData>(
    () => (details.data ? { ...publicInvitation, events: details.data.events, giftInfo: details.data.giftInfo } : publicInvitation),
    [publicInvitation, details.data],
  );
  const names = coupleNames(invitation);

  // Wishes saved while offline are sent as soon as the invitation is open and a signal is there.
  useEffect(() => startWishQueue(), []);

  // Fetch the invitation's photos ahead of time, so they are there offline even if never scrolled to.
  useEffect(() => {
    warmImages([
      invitation.heroImage,
      invitation.groomPhoto,
      invitation.bridePhoto,
      invitation.countdownImage,
      ...invitation.loveStories.map((s) => s.photoUrl),
      ...invitation.gallery.map((g) => (g.mediaType === 'VIDEO' ? g.thumbnailUrl : g.url)),
      ...invitation.giftInfo.map((g) => g.qrisImageUrl),
      ...(invitation.heroSlides ?? []).flatMap((h) => [h.poster, h.type === 'IMAGE' ? h.url : undefined]),
    ]);
    // Cover video first, then the music, then the other videos.
    warmMedia([
      invitation.heroMediaType === 'VIDEO' ? invitation.heroVideoUrl : undefined,
      ...(invitation.heroSlides ?? []).filter((h) => h.type === 'VIDEO').map((h) => h.url),
      invitation.musicUrl,
      ...invitation.gallery.filter((g) => g.mediaType === 'VIDEO').map((g) => g.url),
    ]);
  }, [invitation]);

  // Tell the couple this guest opened their invitation: once per visit, only for a verified guest, never for the admin
  // previewing the page. With no signal the ping waits for the connection to come back.
  const reportedFor = useRef('');
  useEffect(() => {
    if (!isOpen || !guest || isAuthenticated || reportedFor.current === guest.slug) return;
    const code = guest.slug;
    reportedFor.current = code;
    const send = () => publicApi.recordOpen(code).catch(() => window.addEventListener('online', send, { once: true }));
    void send();
  }, [isOpen, guest, isAuthenticated]);

  useEffect(() => {
    document.title = `Pernikahan ${names}`;
  }, [names]);

  // Opening the cover is the user gesture browsers require before audio may play.
  const open = useCallback(() => {
    setIsOpen(true);
    setWanted(true);
    const audio = audioRef.current;
    if (!audio) return;
    const started = audio.play();
    if (heldRef.current) {
      // Held back (a cover video speaks first): the tap only unlocks audio for later (iOS needs this), and the music
      // is wanted. It starts from 0:00 when the cover is passed.
      setWanted(true);
      started
        ?.then(() => {
          if (!heldRef.current) return;
          audio.pause();
          if (!releasedRef.current) audio.currentTime = 0;
        })
        .catch(() => undefined);
    } else started?.catch(() => undefined);
  }, []);

  const toggle = useCallback(() => {
    const audio = audioRef.current;
    // Held back (a cover video has the floor) or nothing to play: the button only changes whether sound is wanted.
    if (!audio || heldRef.current) {
      setWanted((w) => !w);
      return;
    }
    if (audio.paused) {
      audio.play().catch(() => undefined);
      fadeVolume(audio, 1, 300);
    } else audio.pause();
  }, []);

  const hold = useCallback((on: boolean, ms = 800) => {
    const audio = audioRef.current;
    heldRef.current = on;
    if (!audio) return;
    if (on) {
      fadeVolume(audio, 0, ms, () => {
        if (!heldRef.current) return;
        if (!audio.paused) audio.pause();
        if (!releasedRef.current) audio.currentTime = 0;
      });
    } else {
      // The first release starts the song from its beginning, however far it ran while the tap was unlocking audio.
      if (!releasedRef.current) audio.currentTime = 0;
      releasedRef.current = true;
      if (wantRef.current && audio.paused) audio.play().catch(() => undefined);
      if (wantRef.current) fadeVolume(audio, 1, ms);
    }
  }, []);

  const fadeTo = useCallback((level: number, ms = 800) => {
    if (audioRef.current) fadeVolume(audioRef.current, level, ms);
  }, []);

  const value = useMemo<InvitationContextValue>(
    () => ({
      invitation,
      names,
      guest,
      isCheckingGuest: access.isChecking,
      displayName: access.displayName,
      unlock: access.unlock,
      isOpen,
      open,
      showPass: (rsvp = null) => setPass({ open: true, rsvp }),
      photoMomentsHref: cameraHref(invitation, guest),
      isAdmin: isAuthenticated,
      music: { available: Boolean(invitation.musicUrl), playing, wanted, title: invitation.musicTitle, toggle, fadeTo, hold },
    }),
    [invitation, names, guest, access.isChecking, access.displayName, access.unlock, isOpen, open, isAuthenticated, playing, wanted, toggle, fadeTo, hold],
  );

  return (
    <InvitationContext.Provider value={value}>
      {access.deviceLocked ? (
        <DeviceLocked names={names} message={access.deviceLockedMessage} />
      ) : access.categoryChoice ? (
        <CategoryPicker names={names} category={access.categoryChoice} onPick={access.pickName} />
      ) : (
        children
      )}
      {invitation.musicUrl && (
        <audio
          ref={audioRef}
          src={invitation.musicUrl}
          loop
          preload="none"
          onPlay={() => {
            setPlaying(true);
            setWanted(true);
          }}
          onPause={() => {
            setPlaying(false);
            // A pause the page makes itself (holding the music back) is not the guest turning it off.
            if (!heldRef.current) setWanted(false);
          }}
        />
      )}
      {guest && (
        <GuestPassModal
          open={pass.open}
          onClose={() => setPass((p) => ({ ...p, open: false }))}
          guest={guest}
          coupleNames={names}
          rsvp={pass.rsvp}
          selfCheckIn={invitation.attendance}
        />
      )}
    </InvitationContext.Provider>
  );
};
