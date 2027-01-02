import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, Crop, Film, Frame, Lock, RefreshCcw, RotateCcw, RotateCw, Sliders, Sparkles, Sun, Wind, X } from 'lucide-react';
import type { FrameLayout } from '../film/frameLayout.js';
import { EDIT_FIELDS, LOOK_GROUPS, NO_EDITS, lookById, type Edits, type Look } from '../film/looks.js';
import {
  DUST_VARIANTS,
  LEAK_VARIANTS,
  aspectOf,
  downscale,
  isStoryAspect,
  placeCrop,
  recipeAspect,
  renderPhoto,
  rotatedSize,
  type Recipe,
} from '../film/render.js';

type Panel = 'film' | 'dust' | 'leak' | 'grain' | 'edit' | 'crop' | null;

interface DarkroomProps {
  source: HTMLCanvasElement | HTMLImageElement;
  recipe: Recipe;
  onChange: (update: (r: Recipe) => Recipe) => void;
  /** Private: only the guest and the couple will see the photo. */
  isPrivate: boolean;
  onPrivateChange: (value: boolean) => void;
  looks: Look[];
  eventFrame: HTMLImageElement | null;
  /** Whether the photo sits in front of the event frame or under it. */
  frameLayout?: FrameLayout;
  /** A collage laid out for a photo area cannot change its frame. */
  frameLocked?: boolean;
  remaining: number;
  /** Frames this picture will use up (a collage uses one per shot). */
  cost: number;
  sending: boolean;
  onRetake: () => void;
  onSend: () => void;
  onClose: () => void;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/**
 * The darkroom: drag to reposition, pinch or scroll to zoom, then stack a film look, dust, light bleed,
 * grain, manual edits, a date stamp and a frame. The preview is rendered by the same code as the upload.
 */
export const Darkroom: React.FC<DarkroomProps> = ({
  source,
  recipe,
  onChange,
  isPrivate,
  onPrivateChange,
  looks,
  eventFrame,
  frameLayout,
  frameLocked = false,
  remaining,
  cost,
  sending,
  onRetake,
  onSend,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState<Panel>('film');
  const [confirming, setConfirming] = useState(false);
  const [editKey, setEditKey] = useState<keyof Edits>('brightness');
  const [dragging, setDragging] = useState(false);
  // The gesture hint fades after a few seconds, or at the first touch.
  const [showHint, setShowHint] = useState(true);
  useEffect(() => {
    const t = setTimeout(() => setShowHint(false), 3500);
    return () => clearTimeout(t);
  }, []);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<number | null>(null);
  const aspect = recipeAspect(recipe, eventFrame);
  const frameOn = recipe.frame === 'event' && Boolean(eventFrame);
  // A collage sheet keeps the shape it was made in, so the event frame only fits when that shape matches it.
  const frameFits = Boolean(eventFrame) && !frameLocked && (recipe.aspect === undefined || Math.abs(recipe.aspect - aspectOf('event', eventFrame)) < 0.01);
  const previewSrc = useMemo(() => downscale(source, 1400), [source]);
  const thumbSrc = useMemo(() => downscale(source, 220), [source]);

  // Render the preview once per frame, cheaply while a finger is dragging.
  useEffect(() => {
    const canvas = canvasRef.current;
    const box = boxRef.current;
    if (!canvas || !box) return;
    const id = requestAnimationFrame(() => {
      const width = Math.min(1080, box.clientWidth * Math.min(2, window.devicePixelRatio || 1));
      renderPhoto(previewSrc, recipe, { width, eventFrame, layout: frameLayout, collage: cost > 1, fast: dragging }, canvas);
    });
    return () => cancelAnimationFrame(id);
  }, [previewSrc, recipe, eventFrame, frameLayout, cost, dragging]);

  // --- Gestures: one finger pans, two fingers zoom, a wheel zooms. ---
  const onPointerDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setDragging(true);
    setShowHint(false);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const prev = pointers.current.get(e.pointerId);
    if (!prev || !boxRef.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    if (pts.length >= 2) {
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinch.current) {
        const k = dist / pinch.current;
        onChange((r) => ({ ...r, crop: { ...r.crop, zoom: clamp(r.crop.zoom * k, 1, 4) } }));
      }
      pinch.current = dist;
      return;
    }
    const box = boxRef.current.getBoundingClientRect();
    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    onChange((r) => {
      const p = placeCrop(rotatedSize(previewSrc, r.crop.rotation), { w: box.width, h: box.height }, r.crop);
      return {
        ...r,
        crop: {
          ...r.crop,
          x: p.panX ? clamp(r.crop.x + dx / p.panX, -1, 1) : 0,
          y: p.panY ? clamp(r.crop.y + dy / p.panY, -1, 1) : 0,
        },
      };
    });
  };
  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = null;
    if (!pointers.current.size) setDragging(false);
  };
  const onWheel = (e: React.WheelEvent) =>
    onChange((r) => ({ ...r, crop: { ...r.crop, zoom: clamp(r.crop.zoom * (e.deltaY < 0 ? 1.08 : 0.93), 1, 4) } }));

  const look = lookById(recipe.look);
  const edited = Object.values(recipe.edits).some(Boolean);
  // Everything the filters touched: look, dust, light bleed, grain, edits and the date stamp. Position and frame stay.
  const dirty = recipe.look !== 'none' || recipe.dust > 0 || recipe.leak > 0 || recipe.grain > 0 || recipe.stamp || edited;
  const resetFilters = () => {
    onChange((r) => ({ ...r, look: 'none', strength: 80, dust: 0, leak: 0, grain: 0, stamp: false, edits: { ...NO_EDITS } }));
    setPanel('film');
  };
  const set = <K extends keyof Recipe>(key: K, value: Recipe[K]) => onChange((r) => ({ ...r, [key]: value }));
  const toggle = (id: Exclude<Panel, null>) => setPanel((p) => (p === id ? null : id));

  const tools: { id: string; label: string; icon: React.ReactNode; badge?: string; active: boolean; disabled?: boolean; onClick: () => void }[] = [
    { id: 'retake', label: 'Ulang', icon: <RotateCcw />, active: false, onClick: onRetake },
    // Only offered once there is something to undo, right next to the toolbar's start where it is seen.
    ...(dirty ? [{ id: 'reset', label: 'Reset', icon: <RefreshCcw />, active: false, onClick: resetFilters }] : []),
    {
      id: 'film',
      label: 'Film',
      icon: <Film />,
      badge: look.id === 'none' ? undefined : look.code,
      active: panel === 'film',
      onClick: () => toggle('film'),
    },
    {
      id: 'dust',
      label: 'Debu',
      icon: <Wind />,
      badge: recipe.dust ? `${recipe.dust}/${DUST_VARIANTS}` : undefined,
      active: panel === 'dust',
      onClick: () => toggle('dust'),
    },
    {
      id: 'leak',
      label: 'Bleed',
      icon: <Sun />,
      badge: recipe.leak ? `${recipe.leak}/${LEAK_VARIANTS}` : undefined,
      active: panel === 'leak',
      onClick: () => toggle('leak'),
    },
    {
      id: 'grain',
      label: 'Grain',
      icon: <Sparkles />,
      badge: recipe.grain ? String(recipe.grain) : undefined,
      active: panel === 'grain',
      onClick: () => toggle('grain'),
    },
    {
      id: 'edit',
      label: 'Edit',
      icon: <Sliders />,
      badge: edited ? '•' : undefined,
      active: panel === 'edit',
      onClick: () => toggle('edit'),
    },
    {
      id: 'stamp',
      label: 'Tanggal',
      icon: <CalendarDays />,
      badge: recipe.stamp ? 'on' : undefined,
      active: recipe.stamp,
      onClick: () => set('stamp', !recipe.stamp),
    },
    { id: 'crop', label: 'Posisi', icon: <Crop />, active: panel === 'crop', onClick: () => toggle('crop') },
  ];

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 px-2 py-2">
        <button type="button" className="cam-icon" onClick={onClose} aria-label="Tutup kamera">
          <X className="h-6 w-6" />
        </button>
        <div className="flex items-center gap-2">
          <button
            type="button"
            role="switch"
            aria-checked={isPrivate}
            onClick={() => onPrivateChange(!isPrivate)}
            className={`cam-private-switch ${isPrivate ? 'is-on' : ''}`}
            title="Foto privat hanya terlihat oleh Anda dan mempelai"
          >
            <Lock className="h-4 w-4" aria-hidden="true" />
            Privat
          </button>
          <button type="button" className="cam-send cam-send-top" onClick={() => setConfirming(true)} disabled={sending}>
            {sending ? 'Memproses...' : 'Kirim'}
          </button>
        </div>
      </div>

      <div className="cam-stage min-h-0 flex-1 px-3">
        <div
          ref={boxRef}
          className="cam-window cam-darkroom"
          style={{ width: `min(100cqw, 30rem, calc(100cqh * ${aspect}))`, aspectRatio: String(aspect) }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onWheel={onWheel}
        >
          <canvas ref={canvasRef} className="h-full w-full" role="img" aria-label="Pratinjau foto" />
          {dragging && <span className="cam-thirds" aria-hidden="true" />}
          <p className={`cam-gesture-hint ${showHint ? '' : 'is-off'}`} aria-hidden={!showHint}>
            Geser untuk atur posisi · cubit untuk zoom
          </p>
            {eventFrame && (
              <button
                type="button"
                role="switch"
                aria-checked={frameOn}
                disabled={!frameFits}
                title={frameFits ? undefined : 'Bingkai tidak bisa diubah untuk kolase ini'}
                className="cam-frame-switch"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => set('frame', frameOn ? 'none' : 'event')}
              >
                <Frame className="h-4 w-4" aria-hidden="true" />
                Bingkai
                <span className="cam-switch" aria-hidden="true" />
              </button>
            )}
        </div>
      </div>

      <div className="mx-auto w-full max-w-xl px-3 pt-1">
        {panel === 'film' && (
          <div className="cam-panel">
            <div className="cam-looks no-scrollbar" role="radiogroup" aria-label="Look film">
              {[{ id: 'asli', label: '' }, ...LOOK_GROUPS].map((group) => {
                const items = looks.filter((l) => l.group === group.id);
                if (!items.length) return null;
                return (
                  <React.Fragment key={group.id}>
                    {group.label && <span className="cam-look-group">{group.label}</span>}
                    {items.map((l) => (
                      <LookThumb
                        key={l.id}
                        look={l}
                        source={thumbSrc}
                        recipe={recipe}
                        active={recipe.look === l.id}
                        onPick={() => set('look', l.id)}
                      />
                    ))}
                  </React.Fragment>
                );
              })}
            </div>
            {recipe.look !== 'none' && (
              <label className="cam-slider">
                <span>Kekuatan</span>
                <input type="range" min={0} max={100} value={recipe.strength} onChange={(e) => set('strength', Number(e.target.value))} />
                <output>{recipe.strength}</output>
              </label>
            )}
          </div>
        )}
        {panel === 'dust' && (
          <EffectPanel
            label="Debu"
            hint="Pilih satu. Ketuk lagi pilihan yang sama untuk mematikan."
            count={DUST_VARIANTS}
            value={recipe.dust}
            source={thumbSrc}
            recipe={recipe}
            field="dust"
            onPick={(v) => set('dust', v)}
          />
        )}
        {panel === 'leak' && (
          <EffectPanel
            label="Bleed"
            hint="Kebocoran cahaya film. Pilih satu."
            count={LEAK_VARIANTS}
            value={recipe.leak}
            source={thumbSrc}
            recipe={recipe}
            field="leak"
            onPick={(v) => set('leak', v)}
          />
        )}
        {panel === 'grain' && (
          <div className="cam-panel">
            <label className="cam-slider">
              <span>Grain</span>
              <input type="range" min={0} max={100} value={recipe.grain} onChange={(e) => set('grain', Number(e.target.value))} />
              <output>{recipe.grain}</output>
            </label>
          </div>
        )}
        {panel === 'edit' && (
          <div className="cam-panel">
            <div className="cam-chips no-scrollbar" role="tablist" aria-label="Setelan">
              {EDIT_FIELDS.map((f) => (
                <button
                  key={f.key}
                  type="button"
                  role="tab"
                  aria-selected={editKey === f.key}
                  onClick={() => setEditKey(f.key)}
                  className="cam-chip"
                >
                  {f.label}
                  {recipe.edits[f.key] ? ' •' : ''}
                </button>
              ))}
            </div>
            <label className="cam-slider">
              <span>{EDIT_FIELDS.find((f) => f.key === editKey)?.label}</span>
              <input
                type="range"
                min={EDIT_FIELDS.find((f) => f.key === editKey)?.min ?? -100}
                max={100}
                value={recipe.edits[editKey]}
                onChange={(e) => onChange((r) => ({ ...r, edits: { ...r.edits, [editKey]: Number(e.target.value) } }))}
              />
              <output>{recipe.edits[editKey]}</output>
            </label>
            {edited && (
              <button type="button" className="cam-link" onClick={() => set('edits', { ...NO_EDITS })}>
                Kembalikan semua setelan
              </button>
            )}
          </div>
        )}
        {panel === 'crop' && (
          <div className="cam-panel">
            <div className="cam-chips">
              <button
                type="button"
                className="cam-chip"
                onClick={() =>
                  onChange((r) => ({
                    ...r,
                    crop: { ...r.crop, x: 0, y: 0, rotation: ((r.crop.rotation + 90) % 360) as Recipe['crop']['rotation'] },
                  }))
                }
              >
                <RotateCw className="mr-1 inline h-4 w-4" aria-hidden="true" />
                Putar 90°
              </button>
              <button
                type="button"
                className="cam-chip"
                onClick={() => set('crop', { zoom: 1, x: 0, y: 0, rotation: recipe.crop.rotation })}
              >
                Atur ulang posisi
              </button>
            </div>
            <label className="cam-slider">
              <span>Zoom</span>
              <input
                type="range"
                min={100}
                max={400}
                value={Math.round(recipe.crop.zoom * 100)}
                onChange={(e) => onChange((r) => ({ ...r, crop: { ...r.crop, zoom: Number(e.target.value) / 100 } }))}
              />
              <output>{recipe.crop.zoom.toFixed(1)}×</output>
            </label>
          </div>
        )}

        <div className="cam-tools no-scrollbar pb-[max(1rem,env(safe-area-inset-bottom))]" role="toolbar" aria-label="Alat foto">
          {tools.map((t) => (
            <button
              key={t.id}
              type="button"
              className="cam-tool"
              aria-pressed={t.id === 'retake' || t.id === 'reset' ? undefined : t.active}
              disabled={t.disabled}
              onClick={t.onClick}
            >
              <span className="cam-tool-icon" aria-hidden="true">
                {t.icon}
                {t.badge && <b>{t.badge}</b>}
              </span>
              {t.label}
            </button>
          ))}
        </div>

      </div>
      {confirming && (
        <div className="cam-confirm" role="alertdialog" aria-modal="true" aria-labelledby="cam-confirm-title" aria-describedby="cam-confirm-text">
          <div className="cam-confirm-card">
            <h2 id="cam-confirm-title">Kirim foto ini?</h2>
            <p id="cam-confirm-text">
              Foto akan diunggah dan disimpan di sistem undangan.{' '}
              {isPrivate ? 'Hanya Anda dan mempelai yang bisa melihatnya.' : 'Foto bisa dilihat oleh tamu lain dan tampil di galeri bersama.'}
            </p>
            <p className="cam-confirm-quota">
              Jatah frame Anda: <b>{remaining}</b> <span aria-hidden="true">→</span> <b>{Math.max(0, remaining - cost)}</b>
              {cost > 1 && <span> (kolase memakai {cost} frame)</span>}
            </p>
            <div className="cam-confirm-actions">
              <button type="button" className="cam-link" onClick={() => setConfirming(false)}>
                Periksa lagi
              </button>
              <button
                type="button"
                className="cam-send"
                onClick={() => {
                  setConfirming(false);
                  onSend();
                }}
              >
                Kirim sekarang
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/** A look rendered on the guest's own photo, so the choice is concrete. */
const LookThumb: React.FC<{ look: Look; source: HTMLCanvasElement; recipe: Recipe; active: boolean; onPick: () => void }> = ({
  look,
  source,
  recipe,
  active,
  onPick,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const { crop } = recipe;
  useEffect(() => {
    if (!ref.current) return;
    renderPhoto(
      source,
      { ...recipe, look: look.id, strength: 85, dust: 0, leak: 0, grain: 0, stamp: false, frame: 'none', edits: { ...NO_EDITS } },
      { width: 120 },
      ref.current,
    );
    // Thumbnails only follow the crop; effects would make them noisy.
  }, [source, look.id, crop]);
  return (
    <button type="button" role="radio" aria-checked={active} className="cam-look" onClick={onPick}>
      <canvas ref={ref} aria-hidden="true" />
      <span className="cam-look-code">{look.code === '00' ? '' : look.code}</span>
      <span className="cam-look-name">{look.name}</span>
    </button>
  );
};

/** Variants of dust or light bleed rendered on the guest's own photo: tap one to apply it, tap it again to switch it off. */
const EffectPanel: React.FC<{
  label: string;
  hint: string;
  count: number;
  value: number;
  source: HTMLCanvasElement;
  recipe: Recipe;
  field: 'dust' | 'leak';
  onPick: (value: number) => void;
}> = ({ label, hint, count, value, source, recipe, field, onPick }) => (
  <div className="cam-panel">
    <div className="cam-looks no-scrollbar" role="radiogroup" aria-label={label} title={hint}>
      {Array.from({ length: count + 1 }, (_, i) => (
        <EffectThumb key={i} index={i} source={source} recipe={recipe} field={field} active={value === i} onPick={() => onPick(value === i ? 0 : i)} />
      ))}
    </div>
  </div>
);

const EffectThumb: React.FC<{ index: number; source: HTMLCanvasElement; recipe: Recipe; field: 'dust' | 'leak'; active: boolean; onPick: () => void }> = ({
  index,
  source,
  recipe,
  field,
  active,
  onPick,
}) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const { crop, look, strength, aspect } = recipe;
  useEffect(() => {
    if (!ref.current) return;
    // The look chosen so far stays, so the preview is what the photo would become.
    renderPhoto(
      source,
      { ...recipe, dust: 0, leak: 0, grain: 0, stamp: false, frame: 'none', edits: { ...NO_EDITS }, [field]: index },
      { width: 120 },
      ref.current,
    );
  }, [source, index, field, crop, look, strength, aspect]);
  return (
    <button type="button" role="radio" aria-checked={active} className="cam-look" onClick={onPick} aria-label={index === 0 ? 'Tanpa' : `Pilihan ${index}`}>
      <canvas ref={ref} aria-hidden="true" />
      <span className="cam-look-code">{index === 0 ? '' : String(index).padStart(2, '0')}</span>
      <span className="cam-look-name">{index === 0 ? 'Tanpa' : `#${index}`}</span>
    </button>
  );
};
