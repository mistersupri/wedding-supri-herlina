import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GalleryPhoto } from '@shared/types';

interface Pt {
  x: number;
  y: number;
}

export interface Film {
  /** Corners of the film's centre line, in order. */
  path: Pt[];
  band: number;
  /** Pictures laid along it, already turned to follow each straight run. */
  frames: { x: number; y: number; angle: number; width: number; height: number; photo: string }[];
}

/**
 * One unbroken strip of film that zigzags down a box `w` x `h`. It runs in from beyond the right edge, folds back on the
 * left inside the page, goes out past the right edge again, and so on, so it seems to keep going outside the screen.
 */
export function buildFilm(w: number, h: number, band: number, photos: string[]): Film | null {
  if (!photos.length || w <= 0 || h <= 0) return null;
  const rise = Math.min(560, Math.max(300, h / 3.4));
  const inside = band * 0.5;
  const outside = w + band;
  const path: Pt[] = [];
  let y = -rise * 0.35;
  let atRight = true;
  while (y < h + rise) {
    path.push({ x: atRight ? outside : inside, y });
    atRight = !atRight;
    y += rise;
  }

  const frameH = band * 0.58;
  const frameW = band * 0.92;
  const gap = band * 0.1;
  const frames: Film['frames'] = [];
  let next = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const ux = (b.x - a.x) / length;
    const uy = (b.y - a.y) / length;
    const angle = (Math.atan2(uy, ux) * 180) / Math.PI;
    // Stay clear of the folds, where two runs meet.
    const margin = band * 0.85;
    const room = length - margin * 2;
    const count = Math.max(0, Math.floor((room + gap) / (frameW + gap)));
    const used = count * frameW + (count - 1) * gap;
    for (let k = 0; k < count; k++) {
      const s = margin + (room - used) / 2 + frameW / 2 + k * (frameW + gap);
      const x = a.x + ux * s;
      const yy = a.y + uy * s;
      // Frames far outside the page are never seen.
      if (x < -band || x > w + band || yy < -band || yy > h + band) {
        next++;
        continue;
      }
      frames.push({ x, y: yy, angle, width: frameW, height: frameH, photo: photos[next++ % photos.length] });
    }
  }
  return { path, band, frames };
}

/** Film behind the gallery, made of the couple's own gallery pictures. */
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
  const band = box.w < 768 ? 86 : 124;
  const film = useMemo(() => buildFilm(box.w, box.h, band, photos), [box.w, box.h, band, photos]);
  if (!film) return <div ref={ref} className="lp-ribbon-layer" aria-hidden="true" />;

  const d = film.path.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
  // Layers: the dark band, a light stroke dashed into sprocket holes, then dark again over the middle so only the
  // two outer rows of holes stay visible.
  const edge = band * 0.07;
  const holeRow = band * 0.13;
  const inner = band - 2 * edge;
  const core = inner - 2 * holeRow;
  return (
    <div ref={ref} className="lp-ribbon-layer" aria-hidden="true">
      <svg className="lp-ribbon-svg" viewBox={`0 0 ${box.w} ${box.h}`}>
        <g fill="none" strokeLinejoin="miter" strokeMiterlimit="12">
          <path d={d} stroke="#2f251e" strokeWidth={band} />
          <path d={d} stroke="#f1e6d6" strokeWidth={inner} strokeDasharray={`${band * 0.09} ${band * 0.12}`} />
          <path d={d} stroke="#2f251e" strokeWidth={core} />
        </g>
      </svg>
      {film.frames.map((f, i) => (
        <img
          key={i}
          className="lp-film-frame"
          src={f.photo}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          style={{ width: f.width, height: f.height, left: f.x - f.width / 2, top: f.y - f.height / 2, transform: `rotate(${f.angle}deg)` }}
        />
      ))}
    </div>
  );
};
