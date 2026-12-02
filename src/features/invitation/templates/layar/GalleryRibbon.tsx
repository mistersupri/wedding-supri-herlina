import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GalleryPhoto } from '@shared/types';

interface Frame {
  x: number;
  y: number;
  angle: number;
  photo: string;
}

/** Frames laid along a gentle S-curve down a box `w` x `h`, each turned to follow the curve, so a strip of film seems to wind behind the section. */
export function ribbonFrames(w: number, h: number, length: number, photos: string[]): Frame[] {
  if (!photos.length || w <= 0 || h <= 0) return [];
  const amplitude = Math.min(w * 0.3, 360);
  const wavelength = Math.max(w * 1.6, h / 2.4);
  const x = (y: number) => w / 2 + amplitude * Math.sin(((2 * Math.PI) / wavelength) * y + 0.6);
  const frames: Frame[] = [];
  let travelled = length / 2;
  let prev = { x: x(-length), y: -length };
  for (let y = -length; y <= h + length; y += 2) {
    const cur = { x: x(y), y };
    travelled += Math.hypot(cur.x - prev.x, cur.y - prev.y);
    if (travelled >= length) {
      travelled -= length;
      frames.push({
        x: cur.x,
        y: cur.y,
        // Tangent of the curve at this point.
        angle: (Math.atan2(2, x(y + 1) - x(y - 1)) * 180) / Math.PI,
        photo: photos[frames.length % photos.length],
      });
    }
    prev = cur;
  }
  return frames;
}

/** A film strip behind the gallery, made of the couple's own gallery pictures. */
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
  const length = box.w < 768 ? 96 : 150;
  const frames = useMemo(() => ribbonFrames(box.w, box.h, length, photos), [box.w, box.h, length, photos]);
  const height = length * 0.66;

  return (
    <div ref={ref} className="lp-ribbon-layer" aria-hidden="true">
      {frames.map((f, i) => (
        <span
          key={i}
          className="lp-ribbon-frame"
          style={{
            width: length,
            height,
            // Padding in px: a percentage would be taken from the width of the whole section.
            padding: `${Math.round(height * 0.2)}px ${Math.round(length * 0.04)}px`,
            left: f.x - length / 2,
            top: f.y - height / 2,
            transform: `rotate(${f.angle}deg)`,
          }}
        >
          <img src={f.photo} alt="" loading="lazy" referrerPolicy="no-referrer" />
        </span>
      ))}
    </div>
  );
};
