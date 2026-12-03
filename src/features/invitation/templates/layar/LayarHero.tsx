import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { dateParts } from '../../../../lib/format.js';
import { useInvitation } from '../../InvitationContext.js';
import { usePhotoPool } from '../shared/kit.js';
import { fadeVolume } from '../../../../lib/fadeVolume.js';

interface Slide {
  key: string;
  kind: 'video' | 'image';
  src: string;
  poster?: string;
}

const HOLD_MS = 7000;
/** How long the sound takes to pass between the video and the music. */
const FADE_MS = 900;
/** Silence left between the video's sound and the music. */
const GAP_MS = 450;
const MAX_SLIDES = 3;
const pad = (n: number) => String(n).padStart(2, '0');

/** The couple's own sequence of photos and videos when they set one; else the hero, then gallery videos and photos (up to three scenes). */
function useSlides(): Slide[] {
  const { invitation: inv } = useInvitation();
  const photo = usePhotoPool(inv);
  return useMemo(() => {
    if (inv.heroSlides?.length) {
      return inv.heroSlides.map((s, i) => ({ key: `slide-${i}`, kind: s.type === 'VIDEO' ? ('video' as const) : ('image' as const), src: s.url, poster: s.poster || inv.heroImage }));
    }
    const slides: Slide[] = [];
    if (inv.heroMediaType === 'VIDEO' && inv.heroVideoUrl) slides.push({ key: 'hero-video', kind: 'video', src: inv.heroVideoUrl, poster: inv.heroImage });
    else if (inv.heroImage) slides.push({ key: 'hero-image', kind: 'image', src: inv.heroImage });
    for (const p of inv.gallery.filter((g) => g.mediaType === 'VIDEO')) slides.push({ key: p.id, kind: 'video', src: p.url, poster: p.thumbnailUrl });
    for (const p of inv.gallery.filter((g) => g.mediaType !== 'VIDEO')) slides.push({ key: p.id, kind: 'image', src: p.url });
    if (!slides.length && photo(0)) slides.push({ key: 'pool', kind: 'image', src: photo(0) });
    return slides.slice(0, MAX_SLIDES);
  }, [inv, photo]);
}

/** Full-screen opening scene: the couple's video or photos, names at the foot, the guest's greeting and controls. */
export const LayarHero: React.FC<{ ready?: boolean }> = ({ ready = true }) => {
  const { invitation: inv, isOpen, displayName, isCheckingGuest, music } = useInvitation();
  const slides = useSlides();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(true);
  // The guest silenced the video's own sound (the music then plays as usual).
  const [videoMuted, setVideoMuted] = useState(false);
  const root = useRef<HTMLElement>(null);
  const videos = useRef<Record<string, HTMLVideoElement | null>>({});
  const count = slides.length;
  const current = slides[index];
  const d = dateParts(inv.weddingDate);

  const go = useCallback((n: number) => setIndex((i) => (count ? (i + n + count) % count : 0)), [count]);

  useEffect(() => {
    const later: number[] = [];
    for (const [key, v] of Object.entries(videos.current)) {
      if (!v) continue;
      if (key === current?.key && isOpen && ready && inView && !paused) v.play().catch(() => undefined);
      // Scrolled away: keep playing while its sound fades out, then stop.
      else if (key === current?.key && !inView && !paused) later.push(window.setTimeout(() => v.pause(), FADE_MS + 60));
      else v.pause();
    }
    return () => later.forEach(clearTimeout);
  }, [current, isOpen, ready, inView, paused]);

  // Sound: while the cover is on screen, the video's own sound plays and the music is held back. Scrolled past, the video fades out
  // and then, after a short silence, the music starts and fades in; back on the cover, the other way round. The two never overlap.
  // A guest who paused the music hears neither; one who asked for the music (while the video spoke) hears the music only.
  const wantsSound = music.available ? music.wanted && !music.preferred : true;
  const videoSound = isOpen && ready && inView && !paused && !videoMuted && wantsSound && current?.kind === 'video';
  const { hold } = music;
  const musicSounding = useRef(false);
  musicSounding.current = music.playing;
  useEffect(() => {
    const timers: number[] = [];
    const waiting = !ready && slides[0]?.kind === 'video';
    const audibleVideo = Object.values(videos.current).some((v) => v && !v.muted && v.volume > 0.05);
    if (videoSound) {
      // Music out first; the video comes in once it has gone (at once if the music was not sounding).
      hold(true, FADE_MS);
      const wait = musicSounding.current ? FADE_MS + GAP_MS : 0;
      timers.push(
        window.setTimeout(() => {
          for (const [key, v] of Object.entries(videos.current)) {
            if (v && key === current?.key) {
              if (v.muted) {
                v.volume = 0;
                v.muted = false;
              }
              fadeVolume(v, 1, FADE_MS);
            }
          }
        }, wait),
      );
      for (const [key, v] of Object.entries(videos.current)) {
        if (v && key !== current?.key && !v.muted) fadeVolume(v, 0, FADE_MS, () => (v.muted = true));
      }
    } else {
      // Video out first; the music comes in once it has gone, after a short silence (at once if the video was silent).
      for (const v of Object.values(videos.current)) if (v && !v.muted) fadeVolume(v, 0, FADE_MS, () => (v.muted = true));
      const wait = audibleVideo ? FADE_MS + GAP_MS : 0;
      if (waiting) hold(true, FADE_MS);
      else timers.push(window.setTimeout(() => hold(false, FADE_MS), wait));
    }
    return () => timers.forEach(clearTimeout);
  }, [current, videoSound, hold, ready, slides]);

  useEffect(() => {
    if (!current || current.kind !== 'image' || count < 2 || paused || !inView) return;
    const t = setTimeout(() => go(1), HOLD_MS);
    return () => clearTimeout(t);
  }, [current, count, paused, inView, go]);

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    // On screen once a good part of it shows, off screen once most of it is gone; in between it keeps its state, so a
    // small scroll near the edge cannot flip the sound back and forth.
    const io = new IntersectionObserver(
      (entries) => {
        const ratio = entries[entries.length - 1].intersectionRatio;
        setInView((was) => (ratio >= 0.4 ? true : ratio < 0.15 ? false : was));
      },
      { threshold: [0, 0.15, 0.4, 0.7, 1] },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const hasVideo = slides.some((s) => s.kind === 'video');
  return (
    <section ref={root} id="top" className="lp-hero" aria-roledescription="carousel" aria-label="Sampul undangan">
      <div className="lp-hero-media">
        {slides.map((s, i) => (
          <div key={s.key} className={`lp-hero-slide ${i === index ? 'is-on' : ''}`} aria-hidden={i !== index}>
            {s.kind === 'video' ? (
              <video
                ref={(v) => {
                  videos.current[s.key] = v;
                  // Silent until the sound logic above lets it speak (also lets it autoplay).
                  if (v && !v.dataset.ready) {
                    v.dataset.ready = '1';
                    v.muted = true;
                  }
                }}
                src={s.src}
                poster={s.poster}
                playsInline
                loop={count === 1}
                preload={i === 0 ? 'auto' : 'metadata'}
                onEnded={() => count > 1 && go(1)}
              />
            ) : (
              <img src={s.src} alt={i === index ? `Foto ${inv.groomShortName} dan ${inv.brideShortName}` : ''} referrerPolicy="no-referrer" />
            )}
          </div>
        ))}
      </div>
      <div className="lp-hero-shade" aria-hidden="true" />
      <div className="lp-hero-ui">
        <p className="lp-hero-meta">
          <span>Undangan Pernikahan</span>
          <time dateTime={inv.weddingDate}>
            {Number(d.day)} {d.monthName} {d.year}
          </time>
        </p>
        <h1 className="lp-hero-names">
          {inv.groomShortName} <em>&amp;</em> {inv.brideShortName}
        </h1>
        <div className="lp-hero-foot">
          <div className="lp-hero-guest">
            <p className="lp-to">
              Kepada Yth.
              <small>Bapak/Ibu/Saudara/i</small>
            </p>
            <p className="lp-guest-pill">{isCheckingGuest ? 'Memeriksa undangan…' : displayName}</p>
          </div>
          <div className="lp-hero-ctrl">
            {hasVideo && (
              <button type="button" className="lp-round" onClick={() => setPaused((p) => !p)} aria-pressed={paused} aria-label={paused ? 'Putar video' : 'Jeda video'}>
                {paused ? <Play size={16} aria-hidden="true" /> : <Pause size={16} aria-hidden="true" />}
              </button>
            )}
            {current?.kind === 'video' && (
              <button
                type="button"
                className="lp-round"
                onClick={() => setVideoMuted((m) => !m)}
                aria-pressed={videoMuted}
                aria-label={videoMuted ? 'Nyalakan suara video' : 'Matikan suara video'}
              >
                {videoMuted ? <VolumeX size={16} aria-hidden="true" /> : <Volume2 size={16} aria-hidden="true" />}
              </button>
            )}
            {count > 1 && (
              <>
                <span className="lp-count-n" aria-live="polite">
                  {pad(index + 1)} / {pad(count)}
                </span>
                <button type="button" className="lp-round" onClick={() => go(-1)} aria-label="Sebelumnya">
                  ←
                </button>
                <button type="button" className="lp-round" onClick={() => go(1)} aria-label="Berikutnya">
                  →
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
