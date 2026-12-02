import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GalleryPhoto } from '@shared/types';

export interface Strip {
  /** Centre of the strip. */
  x: number;
  y: number;
  /** Length along its direction, and the angle in degrees. */
  length: number;
  angle: number;
  photos: string[];
}

/**
 * Straight strips of film that zigzag down a box `w` x `h`: each runs from one side to the other at a slant, and the next
 * one turns back, so the film looks folded over at the edges. Strips overlap a little at the turns.
 */
export function buildStrips(w: number, h: number, band: number, frame: number, photos: string[]): Strip[] {
  if (!photos.length || w <= 0 || h <= 0) return [];
  const rise = Math.min(640, Math.max(360, h / 3.2));
  const gap = 10;
  const strips: Strip[] = [];
  let next = 0;
  let fromRight = true;
  for (let y = -band; y < h + rise * 0.5; y += rise) {
    const a = { x: fromRight ? w - band : band, y };
    const b = { x: fromRight ? band : w - band, y: y + rise };
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const count = Math.max(2, Math.floor((length - band) / (frame + gap)));
    strips.push({
      x: (a.x + b.x) / 2,
      y: (a.y + b.y) / 2,
      length: length + band,
      angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      photos: Array.from({ length: count }, () => photos[next++ % photos.length]),
    });
    fromRight = !fromRight;
  }
  return strips;
}

/** Film strips behind the gallery, made of the couple's own gallery pictures. */
export const GalleryRibbon: React.FC<{ items: GalleryPhoto[] }> = ({ items }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () => setBox({ w: el.clientWidth, h: el.clientHeight });
    read();
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const photos = useMemo(
    () => items.map((p) => (p.mediaType === 'VIDEO' ? p.thumbnailUrl : p.url)).filter((u): u is string => Boolean(u)),
    [items],
  );
  const small = box.w < 768;
  const frame = small ? 84 : 128;
  const band = small ? 78 : 112;
  const strips = useMemo(() => buildStrips(box.w, box.h, band, frame, photos), [box.w, box.h, band, frame, photos]);

  return (
    <div ref={ref} className="lp-ribbon-layer" aria-hidden="true">
      {strips.map((s, i) => (
        <div
          key={i}
          className="lp-strip"
          style={{ width: s.length, height: band, left: s.x - s.length / 2, top: s.y - band / 2, transform: `rotate(${s.angle}deg)`, '--hole': `${Math.round(band * 0.13)}px` } as React.CSSProperties}
        >
          {s.photos.map((src, k) => (
            <img key={k} src={src} alt="" loading="lazy" referrerPolicy="no-referrer" style={{ width: frame }} />
          ))}
        </div>
      ))}
    </div>
  );
};
