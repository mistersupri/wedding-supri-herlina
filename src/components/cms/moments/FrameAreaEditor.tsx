import React, { useRef } from 'react';
import { Button } from '../../ui/Button.js';

export interface AreaRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Shapes the photo area can be locked to, as width over height. */
export const AREA_RATIOS: { label: string; value: number | null }[] = [
  { label: 'Bebas', value: null },
  { label: '1:1', value: 1 },
  { label: '3:4', value: 3 / 4 },
  { label: '4:3', value: 4 / 3 },
  { label: '2:3', value: 2 / 3 },
  { label: '3:2', value: 3 / 2 },
  { label: '4:5', value: 4 / 5 },
  { label: '1:2', value: 1 / 2 },
  { label: '2:1', value: 2 },
  { label: '9:16', value: 9 / 16 },
  { label: '16:9', value: 16 / 9 },
];

const MIN = 0.12;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Largest rectangle of this pixel shape (`ratio`) that fits inside the frame, centred on (cx, cy) as far as the edges allow. */
export function fitRatio(ratio: number, frameAspect: number, wanted: { w: number; cx: number; cy: number }): AreaRect {
  // In frame units (height 1) the frame is `frameAspect` wide; a fraction width w is w * frameAspect of those units.
  let w = clamp(wanted.w, MIN, 1);
  let h = (w * frameAspect) / ratio;
  if (h > 1) {
    h = 1;
    w = (h * ratio) / frameAspect;
  }
  if (w > 1) {
    w = 1;
    h = (w * frameAspect) / ratio;
  }
  return { w, h, x: clamp(wanted.cx - w / 2, 0, 1 - w), y: clamp(wanted.cy - h / 2, 0, 1 - h) };
}

type Corner = 'nw' | 'ne' | 'sw' | 'se';
const CORNERS: { id: Corner; className: string; cursor: string }[] = [
  { id: 'nw', className: '-left-3 -top-3', cursor: 'nwse-resize' },
  { id: 'ne', className: '-right-3 -top-3', cursor: 'nesw-resize' },
  { id: 'sw', className: '-left-3 -bottom-3', cursor: 'nesw-resize' },
  { id: 'se', className: '-right-3 -bottom-3', cursor: 'nwse-resize' },
];

/**
 * Where the guest's photo goes on the frame, set by hand: drag the box to move it, drag a corner to resize it,
 * or pick a shape (1:1, 3:4, 4:3 ...) to lock the box to it. No numbers to type.
 */
export const FrameAreaEditor: React.FC<{
  frameUrl: string;
  /** Width over height of the frame picture. */
  frameAspect: number;
  /** Frame drawn under the photo box (a solid frame) rather than over it. */
  frameBelow: boolean;
  rect: AreaRect;
  onChange: (rect: AreaRect) => void;
  /** The shape the box is locked to, or null when it is free. */
  ratio: number | null;
  onRatio: (ratio: number | null) => void;
}> = ({ frameUrl, frameAspect, frameBelow, rect, onChange, ratio, onRatio }) => {
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: 'move' | Corner; start: AreaRect; px: number; py: number } | null>(null);

  const point = (e: React.PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    return { px: clamp((e.clientX - r.left) / r.width, 0, 1), py: clamp((e.clientY - r.top) / r.height, 0, 1) };
  };

  const begin = (kind: 'move' | Corner) => (e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
    const p = point(e);
    drag.current = { kind, start: rect, ...p };
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const { px, py } = point(e);
    const s = d.start;
    if (d.kind === 'move') {
      onChange({ ...s, x: clamp(s.x + (px - d.px), 0, 1 - s.w), y: clamp(s.y + (py - d.py), 0, 1 - s.h) });
      return;
    }
    // The corner opposite the one being dragged stays where it is.
    const west = d.kind === 'nw' || d.kind === 'sw';
    const north = d.kind === 'nw' || d.kind === 'ne';
    const ax = west ? s.x + s.w : s.x;
    const ay = north ? s.y + s.h : s.y;
    const maxW = west ? ax : 1 - ax;
    const maxH = north ? ay : 1 - ay;
    let w = clamp(Math.abs(px - ax), MIN, maxW);
    let h = clamp(Math.abs(py - ay), MIN, maxH);
    if (ratio) {
      // Follow whichever of the two sizes the pointer asks for more, then shrink to fit the room that is left.
      const fromW = { w, h: (w * frameAspect) / ratio };
      const fromH = { w: (h * ratio) / frameAspect, h };
      const pick = fromW.w >= fromH.w ? fromW : fromH;
      const k = Math.min(1, maxW / pick.w, maxH / pick.h);
      w = pick.w * k;
      h = pick.h * k;
    }
    onChange({ x: west ? ax - w : ax, y: north ? ay - h : ay, w, h });
  };

  const end = () => {
    drag.current = null;
  };

  const key = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 0.05 : 0.01;
    const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
    const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    onChange({ ...rect, x: clamp(rect.x + dx, 0, 1 - rect.w), y: clamp(rect.y + dy, 0, 1 - rect.h) });
  };

  const pct = (v: number) => `${(v * 100).toFixed(2)}%`;
  const choose = (value: number | null) => {
    onRatio(value);
    if (value) onChange(fitRatio(value, frameAspect, { w: rect.w, cx: rect.x + rect.w / 2, cy: rect.y + rect.h / 2 }));
  };
  const resize = (w: number) => {
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;
    const shape = ratio ?? (rect.w * frameAspect) / rect.h;
    onChange(fitRatio(shape, frameAspect, { w, cx, cy }));
  };
  const shapeLabel = () => {
    const now = (rect.w * frameAspect) / rect.h;
    const hit = AREA_RATIOS.find((r) => r.value && Math.abs(r.value - now) / r.value < 0.03);
    return hit ? hit.label : 'bebas';
  };

  return (
    <div>
      <div
        ref={box}
        className="relative mx-auto w-full max-w-[19rem] touch-none select-none overflow-hidden rounded-xs border border-line bg-[linear-gradient(160deg,#6f6253,#c9b79d_55%,#8a7a68)]"
        style={{ aspectRatio: String(frameAspect) }}
      >
        {frameUrl && <img src={frameUrl} alt="" draggable={false} className={`pointer-events-none absolute inset-0 h-full w-full ${frameBelow ? '' : 'z-0'}`} />}
        <div
          role="group"
          tabIndex={0}
          aria-label="Area foto. Seret untuk memindahkan, atau gunakan tombol panah."
          onKeyDown={key}
          onPointerDown={begin('move')}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          className="absolute z-10 cursor-move border-2 border-dashed border-white bg-primary/30 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] outline-offset-2 focus-visible:outline-2 focus-visible:outline-white"
          style={{ left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) }}
        >
          <span className="pointer-events-none absolute inset-0 grid place-items-center text-xs font-semibold text-white drop-shadow">Foto tamu</span>
          {CORNERS.map((c) => (
            <span
              key={c.id}
              aria-hidden="true"
              onPointerDown={begin(c.id)}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
              className={`absolute grid h-6 w-6 place-items-center ${c.className}`}
              style={{ cursor: c.cursor }}
            >
              <span className="block h-4 w-4 rounded-full border-2 border-primary bg-white shadow" />
            </span>
          ))}
        </div>
      </div>
      <p className="mt-2 text-center text-xs text-ink-soft">Seret kotak untuk memindahkan, seret titik di sudutnya untuk mengubah ukuran. Bentuk sekarang: {shapeLabel()}.</p>

      <div className="mt-4">
        <p className="mb-1.5 text-sm font-semibold">Bentuk area foto</p>
        <div role="radiogroup" aria-label="Bentuk area foto" className="flex flex-wrap gap-1.5">
          {AREA_RATIOS.map((r) => {
            const active = ratio === r.value;
            return (
              <button
                key={r.label}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => choose(r.value)}
                className={`min-h-10 rounded-full border px-3 text-sm font-semibold ${active ? 'border-primary bg-primary text-on-primary' : 'border-field bg-card hover:bg-paper-2'}`}
              >
                {r.label}
              </button>
            );
          })}
        </div>
      </div>

      <label className="mt-4 block">
        <span className="mb-1 flex justify-between text-sm font-semibold">
          Ukuran <span className="font-normal text-ink-soft">kecil — besar</span>
        </span>
        <input
          type="range"
          min={12}
          max={100}
          value={Math.round(rect.w * 100)}
          onChange={(e) => resize(Number(e.target.value) / 100)}
          aria-label="Ukuran area foto"
          className="h-11 w-full accent-[var(--primary)]"
        />
      </label>

      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => onChange({ ...rect, x: (1 - rect.w) / 2, y: (1 - rect.h) / 2 })}>
          Tengahkan
        </Button>
        <Button variant="secondary" size="sm" onClick={() => onChange({ ...rect, x: (1 - rect.w) / 2 })}>
          Tengah ke samping
        </Button>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => (ratio ? onChange(fitRatio(ratio, frameAspect, { w: 1, cx: 0.5, cy: 0.5 })) : onChange({ x: 0, y: 0, w: 1, h: 1 }))}
        >
          Penuhi bingkai
        </Button>
      </div>
    </div>
  );
};
