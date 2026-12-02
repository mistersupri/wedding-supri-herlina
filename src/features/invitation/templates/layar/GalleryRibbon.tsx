import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GalleryPhoto } from '@shared/types';

interface Pt {
  x: number;
  y: number;
}

interface Ribbon {
  /** Outline of the continuous band: one edge down, the other edge back up. */
  band: string;
  /** The two rows of sprocket holes, as polylines running along each edge. */
  holeLines: [string, string];
  frames: { x: number; y: number; angle: number; photo: string }[];
}

const toPoints = (pts: Pt[]) => pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');

/**
 * A strip of film winding down a box `w` x `h`: one unbroken band (so the curves never come apart), two rows of
 * sprocket holes along its edges, and the gallery photos laid on it, each turned to follow the curve.
 */
export function buildRibbon(w: number, h: number, length: number, photos: string[]): Ribbon | null {
  if (!photos.length || w <= 0 || h <= 0) return null;
  const half = length * 0.33 + 14;
  // Gentle curves only: the radius of the bends must stay larger than the width of the band.
  const amplitude = Math.min(w * 0.26, 300);
  const wavelength = Math.max(w * 1.8, h / 2);
  const x = (y: number) => w / 2 + amplitude * Math.sin(((2 * Math.PI) / wavelength) * y + 0.6);

  const center: Pt[] = [];
  for (let y = -length; y <= h + length; y += 4) center.push({ x: x(y), y });
  const normal = (i: number): Pt => {
    const a = center[Math.max(0, i - 1)];
    const b = center[Math.min(center.length - 1, i + 1)];
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
  };
  const offset = (d: number) => center.map((p, i) => ({ x: p.x + normal(i).x * d, y: p.y + normal(i).y * d }));
  const left = offset(-half);
  const right = offset(half);
  const holeLeft = offset(-half + 6);
  const holeRight = offset(half - 6);

  const frames: Ribbon['frames'] = [];
  let travelled = length / 2;
  for (let i = 1; i < center.length; i++) {
    travelled += Math.hypot(center[i].x - center[i - 1].x, center[i].y - center[i - 1].y);
    if (travelled >= length * 1.04) {
      travelled -= length * 1.04;
      const a = center[i - 1];
      const b = center[Math.min(center.length - 1, i + 1)];
      frames.push({ x: center[i].x, y: center[i].y, angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI, photo: photos[frames.length % photos.length] });
    }
  }
  return {
    band: toPoints([...left, ...right.reverse()]),
    holeLines: [toPoints(holeLeft), toPoints(holeRight)],
    frames,
  };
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
  const ribbon = useMemo(() => buildRibbon(box.w, box.h, length, photos), [box.w, box.h, length, photos]);
  const height = length * 0.66;

  return (
    <div ref={ref} className="lp-ribbon-layer" aria-hidden="true">
      {ribbon && (
        <>
          <svg className="lp-ribbon-svg" viewBox={`0 0 ${box.w} ${box.h}`}>
            <polygon points={ribbon.band} fill="#2f251e" fillOpacity="0.78" />
            {ribbon.holeLines.map((line) => (
              <polyline key={line} points={line} fill="none" stroke="#f1e6d6" strokeWidth="7" strokeDasharray="9 11" />
            ))}
          </svg>
          {ribbon.frames.map((f, i) => (
            <span
              key={i}
              className="lp-ribbon-frame"
              style={{ width: length, height, left: f.x - length / 2, top: f.y - height / 2, transform: `rotate(${f.angle}deg)` }}
            >
              <img src={f.photo} alt="" loading="lazy" referrerPolicy="no-referrer" />
            </span>
          ))}
        </>
      )}
    </div>
  );
};
