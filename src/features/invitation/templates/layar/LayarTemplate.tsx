import React, { useEffect, useRef, useState } from 'react';
import { CalendarPlus, Camera, Check, MapPin, QrCode, Volume2, VolumeX, X } from 'lucide-react';
import { useInvitation } from '../../InvitationContext.js';
import { useGuestbook } from '../../hooks/useGuestbook.js';
import { useCountdown } from '../../../../hooks/useCountdown.js';
import { useCopy } from '../../../../hooks/useCopy.js';
import { useActiveSection } from '../../../../hooks/useActiveSection.js';
import { dateParts, formatDateTime, initials } from '../../../../lib/format.js';
import { googleCalendarUrl } from '../../../../lib/calendar.js';
import { GalleryLightbox } from '../../../../components/wedding/GalleryLightbox.js';
import { GiftQrDialog, timeRange, usePhotoPool } from '../shared/kit.js';
import { TemplateRsvp } from '../shared/TemplateRsvp.js';
import { LayarCover } from './LayarCover.js';
import { LayarHero } from './LayarHero.js';
import { FallingFlowers } from './FallingFlowers.js';
import type { GiftAccount, WeddingEvent } from '@shared/types';
import swagBottom from './assets/swag-bottom.webp';
import cornerLeft from './assets/corner-left.webp';
import { LAYAR_IMAGES } from '../../../../lib/preloadTemplate.js';

const [, , cornerBr] = LAYAR_IMAGES;
import sprigD from './assets/sprig-d.webp';
import orchidA from './assets/orchid-1.webp';
import orchidB from './assets/orchid-5.webp';
import rings from './assets/rings.webp';
import bouquet from './assets/bouquet.webp';
import garland from './assets/garland.webp';
import divider from './assets/divider.webp';
import { GalleryRibbon } from './GalleryRibbon.js';
import './layar.css';

const NAV = [
  { id: 'top', label: 'Home' },
  { id: 'kisah', label: 'Kisah Kami' },
  { id: 'acara', label: 'Acara' },
  { id: 'rsvp', label: 'RSVP' },
  { id: 'galeri', label: 'Galeri' },
];

/** Rises into place as it scrolls into view (see useScrollAnimations); `repeat` is accepted for older call sites and always applies. */
const Reveal: React.FC<{ children: React.ReactNode; className?: string; delay?: number; as?: 'div' | 'li'; repeat?: boolean }> = ({
  children,
  className,
  delay = 0,
  as: Tag = 'div',
}) => (
  <Tag className={className} data-anim="rise" style={{ '--d': `${delay}s` } as React.CSSProperties}>
    {children}
  </Tag>
);

const pad2 = (n: number) => String(n).padStart(2, '0');
const igHandle = (ig: string) => ig.replace('@', '').trim();
const scrollToId = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

/** "Putra pertama dari Bpk. A & Ibu B" -> ["Putra pertama dari", "Bpk. A & Ibu B"]. */
function splitParents(text: string): [string, string] {
  const m = /^\s*((?:putra|putri)\b[^\n]*?\bdari)\s+([\s\S]+)$/i.exec(text);
  return m ? [m[1].trim(), m[2].trim()] : ['', text];
}

/** The last part of an address ("Jl. Sudirman 1, Jakarta Selatan" -> "Jakarta Selatan"); empty until a guest unlocks it. */
const cityOf = (address: string) => address.split(',').map((s) => s.trim()).filter(Boolean).pop() || '';

const Ornament: React.FC<{ className?: string }> = ({ className = '' }) => <img className={`lp-ornament ${className}`} data-anim="draw-x" src={divider} alt="" aria-hidden="true" loading="lazy" />;

/** Writes how far a section has travelled through the viewport (0..1) as `--p` on it. `through` = the section is taller than the screen (sticky stage). */
function useScrollProgress(ref: React.RefObject<HTMLElement | null>, sticky = false) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const vh = window.innerHeight;
      const p = sticky ? -r.top / Math.max(1, r.height - vh) : (vh - r.top) / (vh + r.height);
      el.style.setProperty('--p', Math.min(1, Math.max(0, p)).toFixed(4));
    };
    const onScroll = () => (raf ||= requestAnimationFrame(update));
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, [ref, sticky]);
}

/**
 * Scroll reveals play only while the guest scrolls down. Reading downwards, an element animates in when it comes
 * on screen; once it has gone off the top it stays as it is. Scrolling back up shows everything instantly, and an
 * element that leaves through the bottom is reset, so the next pass downwards plays its animation again.
 */
function useScrollAnimations(ref: React.RefObject<HTMLElement | null>, enabled: boolean) {
  useEffect(() => {
    const root = ref.current;
    if (!root || !enabled) return;
    let lastY = window.scrollY;
    let up = false;
    const onScroll = () => {
      const y = window.scrollY;
      if (y !== lastY) up = y < lastY;
      lastY = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });

    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const el = e.target as HTMLElement;
          if (e.intersectionRatio >= 0.18) {
            if (el.classList.contains('is-in')) continue;
            if (up) {
              // Arriving from above while scrolling up: no animation, just there.
              el.classList.add('lp-instant', 'is-in');
              requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove('lp-instant')));
            } else el.classList.add('is-in');
          } else if (!e.isIntersecting && e.boundingClientRect.top > 0) {
            // Below the screen again (scrolled back up past it): ready to play on the next pass down.
            el.classList.remove('is-in');
          }
        }
      },
      { threshold: [0, 0.18], rootMargin: '0px 0px -6% 0px' },
    );
    const seen = new WeakSet<Element>();
    const scan = () =>
      root.querySelectorAll('[data-anim]').forEach((el) => {
        if (seen.has(el)) return;
        seen.add(el);
        // Anything already above the screen when it mounts (a late-loading list) is simply shown.
        if (el.getBoundingClientRect().bottom < 0) el.classList.add('lp-instant', 'is-in');
        io.observe(el);
      });
    scan();
    const mo = new MutationObserver(scan);
    mo.observe(root, { childList: true, subtree: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      io.disconnect();
      mo.disconnect();
    };
  }, [ref, enabled]);
}

/* ------------------------------------------------------------------ Nav */

const Nav: React.FC = () => {
  const { invitation, music, guest, showPass, photoMomentsHref } = useInvitation();
  const heroHasVideo = invitation.heroMediaType === 'VIDEO' && Boolean(invitation.heroVideoUrl);
  const links = NAV.filter((n) => n.id !== 'rsvp' || guest);
  const active = useActiveSection(links.slice(1).map((n) => n.id));
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const on = () => setStuck(window.scrollY > 40);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <nav className={`lp-nav ${stuck ? 'is-stuck' : ''}`} aria-label="Navigasi undangan">
      <a className="lp-brand" href="#top" onClick={(e) => (e.preventDefault(), scrollToId('top'))}>
        {invitation.groomShortName} <em>&amp;</em> {invitation.brideShortName}
      </a>
      <ul className="lp-nav-links">
        {links.map((n) => (
          <li key={n.id}>
            <a href={`#${n.id}`} aria-current={active === n.id ? 'true' : undefined} onClick={(e) => (e.preventDefault(), scrollToId(n.id))}>
              {n.label}
            </a>
          </li>
        ))}
      </ul>
      <div className="lp-nav-actions">
        {guest && (
          <button type="button" className="lp-nav-btn" onClick={() => showPass()} aria-label="Kartu tamu">
            <QrCode size={16} aria-hidden="true" /> <span className="lp-lbl">Kartu tamu</span>
          </button>
        )}
        {photoMomentsHref && (
          <a className="lp-nav-btn" href={photoMomentsHref} aria-label="Kamera">
            <Camera size={16} aria-hidden="true" /> <span className="lp-lbl">Kamera</span>
          </a>
        )}
        {(music.available || heroHasVideo) && (
          <button
            type="button"
            className="lp-music"
            onClick={music.toggle}
            aria-pressed={music.wanted}
            aria-label={music.wanted ? 'Matikan suara' : 'Nyalakan suara'}
            title={music.wanted ? 'Matikan suara' : 'Nyalakan suara'}
          >
            <span>{music.wanted ? 'On' : 'Off'}</span>
            {music.wanted ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
          </button>
        )}
      </div>
    </nav>
  );
};

/* ------------------------------------------------------------------ Verse */

const Quote: React.FC = () => {
  const { invitation: inv } = useInvitation();
  if (!inv.quoteText) return null;
  return (
    <section className="lp-quote lp-dark lp-dark-2">
      <div className="lp-quote-in">
        <blockquote>
          {inv.quoteSource && (
            <footer data-anim="rise" style={{ '--d': '0.2s' } as React.CSSProperties}>
              {inv.quoteSource}
            </footer>
          )}
          <p data-anim="rise" style={{ '--d': '0.4s' } as React.CSSProperties}>
            “{inv.quoteText}”
          </p>
        </blockquote>
      </div>
    </section>
  );
};

/* ------------------------------------------------------------------ Film strip & story */

const FilmStrip: React.FC = () => {
  const { invitation: inv } = useInvitation();
  const photo = usePhotoPool(inv);
  const ref = useRef<HTMLElement>(null);
  useScrollProgress(ref);
  if (!photo(0)) return null;
  const frames = Array.from({ length: 10 }, (_, i) => photo(i));
  return (
    <section ref={ref} className="lp-filmwrap" aria-hidden="true">
      <div className="lp-film">
        <span className="lp-holes" />
        <div className="lp-film-track">
          {frames.map((src, i) => (
            <img key={i} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" />
          ))}
        </div>
        <span className="lp-holes" />
      </div>
    </section>
  );
};

const FALLBACK_STORY = [
  'Dua hati yang dipertemukan oleh takdir, melangkah bersama dalam doa dan harapan akan masa depan yang penuh berkah.',
  'Kini, dengan penuh syukur, kami melangkah ke jenjang yang lebih suci, dan berharap kehadiran serta doa restu Anda melengkapi kebahagiaan kami.',
];

const Story: React.FC = () => {
  const { invitation: inv } = useInvitation();
  const stories = inv.loveStories;
  return (
    <section id="kisah" className="lp-story lp-tone-paper" aria-label="Kisah kami">
      <h2 className="lp-story-title" data-anim="rise">
        <span className="lp-story-script">Our Favorite</span>
        <span className="lp-story-big">Love Story</span>
      </h2>
      <img className="lp-story-sprig lp-story-sprig-l" src={sprigD} alt="" aria-hidden="true" loading="lazy" />
      <img className="lp-story-sprig lp-story-sprig-r" src={sprigD} alt="" aria-hidden="true" loading="lazy" />
      {stories.length ? (
        <ol className="lp-story-grid">
          {stories.map((s) => (
            <Reveal repeat as="li" key={s.id} className="lp-story-item">
              <p className="lp-story-year">{s.year}</p>
              <h3>{s.title}</h3>
              <p>{s.description}</p>
            </Reveal>
          ))}
        </ol>
      ) : (
        <Reveal repeat className="lp-story-pair">
          <p>{FALLBACK_STORY[0]}</p>
          <span className="lp-vrule" data-anim="draw-y" aria-hidden="true" />
          <p>{FALLBACK_STORY[1]}</p>
        </Reveal>
      )}
    </section>
  );
};

/* ------------------------------------------------------------------ Couple */

const Couple: React.FC = () => {
  const { invitation: inv } = useInvitation();
  const people = [
    { full: inv.groomName, parents: inv.groomParents, photo: inv.groomPhoto, ig: inv.groomInstagram, tilt: -2.5 },
    { full: inv.brideName, parents: inv.brideParents, photo: inv.bridePhoto, ig: inv.brideInstagram, tilt: 2.5 },
  ];
  return (
    <section className="lp-couple-sec lp-tone-sand" aria-labelledby="mempelai-title">
      <div className="lp-swag-head">
        <h2 id="mempelai-title" className="lp-h2" data-anim="track">
          <span className="lp-bg-bride">
            Bride <span aria-hidden="true">&amp;</span>
            <span className="lp-sr"> and</span>
          </span>
          <span className="lp-bg-groom">Groom</span>
        </h2>
        <Ornament />
      </div>
      <div className="lp-couple">
        {people.map((p, i) => {
          const [rel, parents] = splitParents(p.parents);
          return (
            <React.Fragment key={p.full}>
              {i === 1 && (
                <span className="lp-amp" data-anim="pop" aria-hidden="true">
                  &amp;
                </span>
              )}
              <Reveal repeat className="lp-person" delay={i * 0.1}>
                <div className="lp-photo-frame" data-anim="develop" style={{ transform: `rotate(${p.tilt}deg)` }}>
                  {p.photo && <img src={p.photo} alt={p.full} loading="lazy" referrerPolicy="no-referrer" />}
                </div>
                <h3 className="lp-person-name">{p.full}</h3>
                {rel && <p className="lp-person-rel">{rel}</p>}
                <p className="lp-person-parents">{parents}</p>
                {p.ig && (
                  <a className="lp-ig" href={`https://instagram.com/${igHandle(p.ig)}`} target="_blank" rel="noreferrer">
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                      <rect x="3" y="3" width="18" height="18" rx="5" />
                      <circle cx="12" cy="12" r="4" />
                      <circle cx="17.5" cy="6.5" r="0.6" fill="currentColor" />
                    </svg>
                    @{igHandle(p.ig)}
                  </a>
                )}
              </Reveal>
            </React.Fragment>
          );
        })}
      </div>
    </section>
  );
};

/* ------------------------------------------------------------------ Countdown & events */

const Countdown: React.FC = () => {
  const { invitation } = useInvitation();
  const left = useCountdown(invitation.countdownTarget || invitation.weddingDate);
  const units: [number, string][] = [
    [left.days, 'Hari'],
    [left.hours, 'Jam'],
    [left.minutes, 'Menit'],
    [left.seconds, 'Detik'],
  ];
  return (
    <section className={`lp-count lp-dark ${invitation.countdownImage ? 'has-photo' : ''}`} aria-label="Hitung mundur">
      {invitation.countdownImage ? (
        <img className="lp-count-photo" src={invitation.countdownImage} alt="" aria-hidden="true" loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <>
          <img className="lp-orchid lp-orchid-l" src={orchidA} alt="" aria-hidden="true" loading="lazy" />
          <img className="lp-orchid lp-orchid-r" src={orchidB} alt="" aria-hidden="true" loading="lazy" />
        </>
      )}
      <h2 className="lp-save" data-anim="rise">
        <span className="lp-save-a">Save</span>
        <span className="lp-save-the">the</span>
        <span className="lp-save-b">Date</span>
      </h2>
      <div className="lp-count-row">
        <p className="lp-sr" role="timer">
          {left.isPast ? 'Acara sedang berlangsung.' : `${left.days} hari ${left.hours} jam ${left.minutes} menit lagi`}
        </p>
        {units.map(([v, l], i) => (
          <div key={l} className="lp-count-dial" data-anim="pop" style={{ '--d': `${i * 0.14}s` } as React.CSSProperties} aria-hidden="true">
            <b key={v} className="lp-tick">{pad2(v)}</b>
            <small>{l}</small>
          </div>
        ))}
      </div>
      <span className="lp-hrule" data-anim="draw-x" aria-hidden="true" />
      <a className="lp-btn-pill lp-btn-light" href={googleCalendarUrl(invitation)} target="_blank" rel="noreferrer" data-anim="rise">
        <CalendarPlus size={16} aria-hidden="true" /> Simpan Tanggal
      </a>
    </section>
  );
};

/** Two or more events on the same day at the same place are one gathering: shown as one block, side by side. */
const sameGathering = (events: WeddingEvent[]) =>
  events.length > 1 &&
  events.every((e) => e.date === events[0].date && e.venueName.trim().toLowerCase() === events[0].venueName.trim().toLowerCase() && (e.address || '').trim() === (events[0].address || '').trim());

/** "08.00 – 10.00 WIB": dots between hours and minutes, no "Pukul". */
const clock = (e: WeddingEvent) => timeRange(e).replace(/(\d{1,2}):(\d{2})/g, '$1.$2');

/** "Resepsi Pernikahan" -> "Resepsi"; "Akad Nikah" stays as it is. */
const shortTitle = (title: string) => title.replace(/\s+pernikahan\s*$/i, '').trim() || title;

const eventIcon = (e: WeddingEvent) => (/resepsi/i.test(e.title) ? bouquet : rings);

const Venue: React.FC<{ event: WeddingEvent }> = ({ event: e }) => (
  <p className="lp-event-venue">
    {e.venueName}
    {e.address && <small>{e.address}</small>}
  </p>
);

const Events: React.FC = () => {
  const { invitation: inv, guest } = useInvitation();
  const d = dateParts(inv.weddingDate);
  const joined = sameGathering(inv.events);
  const first = inv.events[0];
  // What is the same for every event is said once, below the card; only what differs stays under each title.
  const same = (key: 'dressCode' | 'notes') => (joined && inv.events.every((e) => (e[key] || '') === (first[key] || '')) ? first[key] || '' : '');
  const sharedDress = same('dressCode');
  const sharedNotes = same('notes');
  // "Jumat, 20 November 2026" -> the weekday goes next to the big date, so the date is not written out a second time.
  const weekday = joined ? (first.date || '').split(',')[0].trim() : '';
  return (
    <section id="acara" className="lp-events lp-tone-earth" aria-labelledby="acara-title">
      <img className="lp-corner-fl lp-corner-fl-l" src={cornerLeft} alt="" aria-hidden="true" loading="lazy" />
      <img className="lp-corner-fl lp-corner-fl-r" src={cornerLeft} alt="" aria-hidden="true" loading="lazy" />
      <h2 id="acara-title" className="lp-sr">
        Acara
      </h2>
      <Reveal repeat className="lp-bigdate">
        <b data-anim="pop">{Number(d.day)}</b>
        <p>
          <span aria-hidden="true" />
          {weekday && weekday.length < 12 ? `${weekday.toUpperCase()} · ` : ''}
          {d.monthName.toUpperCase()} {d.year}
        </p>
      </Reveal>
      {joined ? (
        <>
          <Reveal repeat className="lp-joined">
            <img className="lp-joined-logo" data-anim="pop" src={rings} alt="" aria-hidden="true" loading="lazy" />
            <div className="lp-joined-grid">
              {inv.events.map((e, i) => (
                <React.Fragment key={e.id}>
                  {i > 0 && <span className="lp-joined-vr" aria-hidden="true" />}
                  <div className="lp-joined-col">
                    <h3>{shortTitle(e.title)}</h3>
                    <p className="lp-event-time">{clock(e)}</p>
                    {!sharedDress && e.dressCode && <p className="lp-event-note">Busana: {e.dressCode}</p>}
                    {!sharedNotes && e.notes && <p className="lp-event-note">{e.notes}</p>}
                  </div>
                </React.Fragment>
              ))}
            </div>
          </Reveal>
          {guest && (
            <Reveal repeat className="lp-joined-venue">
              <Venue event={first} />
            </Reveal>
          )}
          {(sharedDress || sharedNotes) && (
            <div className="lp-joined-notes">
              {sharedDress && <p>Busana: {sharedDress}</p>}
              {sharedNotes && <p>{sharedNotes}</p>}
            </div>
          )}
        </>
      ) : (
        <div className="lp-events-row">
          {inv.events.map((e, i) => (
            <Reveal repeat key={e.id} className="lp-event" delay={i * 0.08}>
              <img className={`lp-event-rings ${/resepsi/i.test(e.title) ? 'is-bouquet' : ''}`} data-anim="pop" src={eventIcon(e)} alt="" aria-hidden="true" loading="lazy" />
              <h3>{shortTitle(e.title)}</h3>
              <p className="lp-event-time">{clock(e)}</p>
              {e.date && <p className="lp-event-date">{e.date}</p>}
              {guest && <Venue event={e} />}
              {e.dressCode && <p className="lp-event-note">Busana: {e.dressCode}</p>}
              {e.notes && <p className="lp-event-note">{e.notes}</p>}
            </Reveal>
          ))}
        </div>
      )}
      {guest && <MapSection />}
    </section>
  );
};

/** True while the browser has a connection. */
function useOnline() {
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

const MapSection: React.FC = () => {
  const { invitation: inv, guest } = useInvitation();
  const online = useOnline();
  const event = inv.events.find((e) => e.mapsEmbedUrl) || inv.events[0];
  if (!event || !guest) return null;
  return (
    <div className="lp-map" aria-label="Lokasi acara">
      <div className="lp-map-box">
        {event.mapsEmbedUrl && online ? (
          <iframe title={`Peta ${event.venueName}`} src={event.mapsEmbedUrl} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
        ) : (
          <span className="lp-map-ph">
            <MapPin size={34} aria-hidden="true" />
            {online ? event.venueName : `${event.venueName} · peta tampil saat ada internet`}
          </span>
        )}
      </div>
      {event.mapsUrl && (
        <a className="lp-btn-pill" href={event.mapsUrl} target="_blank" rel="noreferrer">
          <MapPin size={16} aria-hidden="true" /> Buka Google Maps
        </a>
      )}
    </div>
  );
};

/* ------------------------------------------------------------------ Gallery */

/** Polaroids lie on top of each other at different angles; the pattern repeats for longer galleries. */
const TILTS = [-7, 5, -3.5, 8, -5.5, 3.5, -8.5, 6];
const LIFTS = [0, 22, -8, 30, 6, -14, 24, 0];

const Gallery: React.FC = () => {
  const { invitation: inv } = useInvitation();
  const items = inv.gallery;
  const [open, setOpen] = useState<number | null>(null);
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  const shown = all ? items : items.slice(0, 8);
  return (
    <section id="galeri" className="lp-gallery lp-tone-paper" aria-labelledby="galeri-title">
      <GalleryRibbon items={items} />
      <img className="lp-garland" data-anim="pop" src={garland} alt="" aria-hidden="true" loading="lazy" />
      <h2 id="galeri-title" className="lp-h2" data-anim="track">
        Galeri
      </h2>
      <p className="lp-sub" data-anim="rise" style={{ '--d': '0.25s' } as React.CSSProperties}>
        Kenangan indah di hari yang istimewa
      </p>
      <ul className="lp-polaroids">
        {shown.map((p, i) => (
          <li
            key={p.id}
            data-anim="drop"
            style={{ '--d': `${(i % 4) * 0.12}s`, '--tilt': `${TILTS[i % TILTS.length]}deg`, '--lift': `${LIFTS[i % LIFTS.length]}px`, zIndex: 1 + ((i * 5) % 7) } as React.CSSProperties}
          >
            <button type="button" className="lp-polaroid" onClick={() => setOpen(i)} aria-label={`Buka foto: ${p.title}`}>
              {p.mediaType === 'VIDEO' ? (
                <>
                  <video src={`${p.url}#t=0.1`} poster={p.thumbnailUrl} muted playsInline preload="metadata" />
                  <span className="lp-video-badge" aria-hidden="true">
                    ▶ Video
                  </span>
                </>
              ) : (
                <img src={p.url} alt="" loading="lazy" referrerPolicy="no-referrer" />
              )}
              <span className="lp-polaroid-cap">{p.title}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="lp-center">
        {items.length > 8 && !all ? (
          <button type="button" className="lp-btn-pill" onClick={() => setAll(true)}>
            Lihat Semua Foto ({items.length})
          </button>
        ) : (
          <button type="button" className="lp-btn-pill" onClick={() => setOpen(0)}>
            Putar Slideshow
          </button>
        )}
      </div>
      <GalleryLightbox items={items} index={open} onIndexChange={setOpen} />
    </section>
  );
};

/* ------------------------------------------------------------------ RSVP, gifts & wishes */

const Gifts: React.FC = () => {
  const { invitation: inv } = useInvitation();
  const { copy, copied, failed } = useCopy();
  const [qr, setQr] = useState<GiftAccount | null>(null);
  if (!inv.giftInfo.length) return null;
  return (
    <div className="lp-info-col">
      <h3 className="lp-card-title">Amplop Digital</h3>
      <p className="lp-card-hint">Doa restu Anda adalah hadiah terindah. Bila ingin berbagi tanda kasih:</p>
      {inv.giftInfo.map((g) => (
        <div key={g.id} className="lp-account" data-anim="rise">
          <p className="lp-account-bank">{g.bankName}</p>
          <p className="lp-account-num">{g.accountNumber || 'Pindai kode QR'}</p>
          <p className="lp-account-name">a.n. {g.accountHolder}</p>
          <div className="lp-account-actions">
            {g.accountNumber && (
              <button type="button" className="lp-btn-mini" onClick={() => copy(g.accountNumber.replace(/\s/g, ''), g.id)}>
                {copied === g.id ? 'Tersalin' : 'Salin'}
              </button>
            )}
            {g.qrisImageUrl && (
              <button type="button" className="lp-btn-mini" onClick={() => setQr(g)}>
                <QrCode size={13} aria-hidden="true" /> QR
              </button>
            )}
          </div>
        </div>
      ))}
      <p role="status" className="lp-error">
        {failed ? 'Peramban menolak menyalin otomatis. Salin nomornya secara manual.' : ''}
      </p>
      <GiftQrDialog gift={qr} onClose={() => setQr(null)} />
    </div>
  );
};

const Rsvp: React.FC = () => {
  const { guest, invitation: inv } = useInvitation();
  if (!guest) return null;
  return (
    <section id="rsvp" className="lp-rsvp lp-dark" aria-labelledby="rsvp-title">
      <img className="lp-orchid lp-orchid-l" src={orchidB} alt="" aria-hidden="true" loading="lazy" />
      {guest && inv.giftInfo.length > 0 && (
        <div className="lp-info-card" data-anim="rise">
          <Gifts />
        </div>
      )}
      <div className="lp-rsvp-card" data-anim="rise">
        <h2 id="rsvp-title" className="lp-card-main" data-anim="track">
          Konfirmasi Kehadiran
        </h2>
        <Ornament />
        <TemplateRsvp prefix="lp" submitLabel="Kirim RSVP" confettiColors={['#A8835A', '#3B2E25', '#F4EBDF']} />
      </div>
    </section>
  );
};

const STATUS: Record<string, { label: string; ok: boolean }> = {
  HADIR: { label: 'Hadir', ok: true },
  TIDAK_HADIR: { label: 'Tidak Hadir', ok: false },
  RAGU: { label: 'Masih ragu', ok: false },
};

const Wishes: React.FC = () => {
  const { invitation: inv } = useInvitation();
  const { wishes, isLoading, isError, refetch } = useGuestbook();
  const [limit, setLimit] = useState(5);
  const mono = `${inv.groomShortName.charAt(0)}&${inv.brideShortName.charAt(0)}`.toUpperCase();
  return (
    <section className="lp-wishes lp-dark lp-dark-2" aria-labelledby="ucapan-title">
      <img className="lp-orchid lp-orchid-r" src={orchidA} alt="" aria-hidden="true" loading="lazy" />
      <h2 id="ucapan-title" className="lp-h2 lp-h2-sm" data-anim="track">
        Buku Tamu
      </h2>
      <p className="lp-sub" data-anim="rise" style={{ '--d': '0.25s' } as React.CSSProperties}>{wishes.length ? `${wishes.length} ucapan & doa` : 'Ucapan & doa dari para tamu'}</p>
      {isLoading ? (
        <p className="lp-muted-center">Memuat ucapan…</p>
      ) : isError ? (
        <p className="lp-muted-center">
          Ucapan belum bisa dimuat.{' '}
          <button type="button" className="lp-textlink" onClick={refetch}>
            Coba lagi
          </button>
        </p>
      ) : !wishes.length ? (
        <p className="lp-muted-center">Belum ada ucapan. Jadilah yang pertama menulis.</p>
      ) : (
        <>
          <ul className="lp-feed">
            {wishes.slice(0, limit).map((w, i) => {
              const st = STATUS[w.attendanceStatus] ?? STATUS.RAGU;
              return (
                <li key={w.id} className="lp-wish" data-anim="rise" style={{ '--d': `${(i % 5) * 0.08}s` } as React.CSSProperties}>
                  <span className="lp-avatar" aria-hidden="true">
                    {initials(w.guestName)}
                  </span>
                  <div className="lp-wish-body">
                    <p className="lp-wish-head">
                      <b>{w.guestName}</b>
                      <span className={`lp-status ${st.ok ? 'is-yes' : ''}`}>
                        {st.ok ? <Check size={12} aria-hidden="true" /> : <X size={12} aria-hidden="true" />}
                        {st.label}
                        {st.ok && w.numberOfGuests > 0 ? ` · ${w.numberOfGuests} kursi` : ''}
                      </span>
                      <time dateTime={w.createdAt}>{formatDateTime(w.createdAt)}</time>
                    </p>
                    {w.message && <p className="lp-wish-msg">{w.message}</p>}
                    {w.voiceUrl && <audio src={w.voiceUrl} controls preload="none" aria-label={`Pesan suara dari ${w.guestName}`} />}
                    {w.reply && (
                      <div className="lp-reply">
                        <span className="lp-reply-mono" aria-hidden="true">
                          {mono}
                        </span>
                        <p>
                          <small>Balasan mempelai</small>
                          {w.reply}
                        </p>
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {wishes.length > limit && (
            <div className="lp-center">
              <button type="button" className="lp-btn-pill" onClick={() => setLimit((n) => n + 5)}>
                Lihat {wishes.length - limit} ucapan lainnya
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
};

/* ------------------------------------------------------------------ Credits */

/** Closing credits on cream paper: the lines rise one after another when the footer comes into view. */
const Credits: React.FC = () => {
  const { invitation: inv, displayName, guest } = useInvitation();
  const people = (s: string) =>
    s
      .replace(/^\s*(putra|putri)\b.*?\bdari\s+/i, '')
      .split(/\s+&\s+|\n/)
      .map((x) => x.trim())
      .filter(Boolean);
  const venues = guest ? [...new Set(inv.events.map((e) => e.venueName).filter(Boolean))] : [];
  const rows: [string, string[]][] = [
    ['Dibintangi oleh', [inv.groomName, inv.brideName]],
    ['Orang tua mempelai pria', people(inv.groomParents)],
    ['Orang tua mempelai wanita', people(inv.brideParents)],
    ...(venues.length ? ([['Lokasi', venues]] as [string, string[]][]) : []),
    ...(inv.musicTitle ? ([['Musik pengiring', [inv.musicTitle]]] as [string, string[]][]) : []),
    ['Tamu kehormatan', [displayName]],
  ];
  const step = (i: number) => ({ '--d': `${i * 0.28}s` }) as React.CSSProperties;
  return (
    <footer className="lp-footer" aria-label="Penutup">
      <img className="lp-corner-bl" src={cornerLeft} alt="" aria-hidden="true" loading="lazy" />
      <img className="lp-corner-br" src={cornerBr} alt="" aria-hidden="true" loading="lazy" />
      <img className="lp-swag-bottom" data-anim="drop" src={swagBottom} alt="" aria-hidden="true" loading="lazy" />
      <div className="lp-footer-in" data-anim="stage">
        {rows.map(([role, names], i) => (
          <div key={role} className="lp-credit lp-rollrow" style={step(i)}>
            <p className="lp-credit-role">{role}</p>
            {names.map((n) => (
              <p key={n} className="lp-credit-name">
                {n}
              </p>
            ))}
          </div>
        ))}
        <p className="lp-thanks lp-rollrow lp-write" style={step(rows.length)}>
          Terima Kasih
        </p>
        <p className="lp-farewell lp-rollrow" style={step(rows.length + 1)}>
          {inv.texts?.closing || 'Merupakan suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i berkenan hadir dan memberikan doa restu.'}
        </p>
        <p className="lp-sign lp-rollrow" style={step(rows.length + 2)}>
          {inv.groomShortName} &amp; {inv.brideShortName}
        </p>
      </div>
    </footer>
  );
};

/** "Layar Perak": a warm paper invitation that opens from a sealed envelope, with orchids falling as it opens. */
const LayarTemplate: React.FC = () => {
  // closed: the envelope is shut or opening; letter: the page slides down into the opened envelope; drop: the envelope leaves; done: it is gone.
  const [stage, setStage] = useState<'closed' | 'letter' | 'drop' | 'done'>('closed');
  const rootRef = useRef<HTMLDivElement>(null);
  const { isOpen, invitation: invForHero, music } = useInvitation();
  // A video cover speaks first: the music is held back from the very first moment and only starts (from 0:00) once the cover is passed.
  const heroIsVideo = invForHero.heroMediaType === 'VIDEO' && Boolean(invForHero.heroVideoUrl);
  useEffect(() => {
    if (heroIsVideo) music.hold(true, 0);
  }, [heroIsVideo, music.hold]);
  useScrollAnimations(rootRef, isOpen);
  return (
    <div className={`lp ${isOpen && stage === 'closed' ? 'lp-pre' : ''}`} ref={rootRef}>
      <LayarCover onLetter={() => setStage('letter')} onDrop={() => setStage('drop')} onOpened={() => setStage('done')} />
      {isOpen && (
        <>
          <Nav />
          <main>
            <LayarHero ready={stage === 'done'} />
            <Quote />
            <Couple />
            <Countdown />
            <Story />
            <FilmStrip />
            <Events />
            <Rsvp />
            <Wishes />
            <Gallery />
          </main>
          <Credits />
        </>
      )}
      <FallingFlowers run={stage === 'drop' || stage === 'done'} />
    </div>
  );
};

export default LayarTemplate;
