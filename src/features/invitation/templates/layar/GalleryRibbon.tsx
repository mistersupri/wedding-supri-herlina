import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GalleryPhoto } from '@shared/types';

interface Pt {
  x: number;
  y: number;
}

export interface Film {
  /** The centre line of each strip. */
  paths: Pt[][];
  band: number;
  /** Pictures laid along it, already turned to follow each straight run. */
  frames: { x: number; y: number; angle: number; width: number; height: number; photo: string }[];
}

/**
 * Separate strips of film, each running right across the page and out of both sides, with a clear gap between them.
 * They lean opposite ways in turn (up to the right, then down to the right), like film hung in loose lengths.
 */
export function buildFilm(w: number, h: number, band: number, photos: string[]): Film | null {
  if (!photos.length || w <= 0 || h <= 0) return null;
  const small = w < 768;
  const pitch = small ? band * 3.3 : band * 3.5;
  const lean = ((small ? 15 : 7) * Math.PI) / 180;
  const half = (w / 2 + band * 2) / Math.cos(lean);
  const frameH = band * 0.58;
  const frameW = band * 0.92;
  const gap = band * 0.1;
  const paths: Pt[][] = [];
  const frames: Film['frames'] = [];
  let next = 0;
  let sign = -1;
  for (let cy = pitch * 0.35; cy < h + band; cy += pitch) {
    const dx = Math.cos(lean) * half;
    const dy = Math.sin(lean) * half * sign;
    paths.push([
      { x: w / 2 - dx, y: cy - dy },
      { x: w / 2 + dx, y: cy + dy },
    ]);
    const angle = ((sign * lean) * 180) / Math.PI;
    const step = frameW + gap;
    const count = Math.ceil((half * 2) / step);
    for (let k = 0; k < count; k++) {
      const s = -half + frameW / 2 + k * step;
      const x = w / 2 + Math.cos(lean) * s;
      const y = cy + Math.sin(lean) * s * sign;
      if (x < -frameW || x > w + frameW) {
        next++;
        continue;
      }
      frames.push({ x, y, angle, width: frameW, height: frameH, photo: photos[next++ % photos.length] });
    }
    sign = -sign;
  }
  return { paths, band, frames };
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

  const d = film.paths.map((path) => path.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')).join(' ');
  // Layers: the dark band, a light stroke dashed into sprocket holes, then dark again over the middle so only the
  // two outer rows of holes stay visible.
  const edge = band * 0.07;
  const holeRow = band * 0.13;
  const inner = band - 2 * edge;
  const core = inner - 2 * holeRow;
  return (
    <div ref={ref} className="lp-ribbon-layer" aria-hidden="true">
      <svg className="lp-ribbon-svg" viewBox={`0 0 ${box.w} ${box.h}`}>
        <g fill="none" strokeLinecap="butt">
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
