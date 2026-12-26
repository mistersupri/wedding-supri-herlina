import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MoreVertical } from 'lucide-react';
import { IconButton } from './Button.js';

export interface MenuItem {
  label: string;
  icon?: React.ReactNode;
  onSelect?: () => void;
  /** Renders as a link that opens in a new tab. */
  href?: string;
  danger?: boolean;
  disabled?: boolean;
  /** A thin line is drawn above this item. */
  separated?: boolean;
}

const ITEM = 'flex min-h-11 w-full items-center gap-3 px-4 text-left text-sm transition-colors hover:bg-paper-2 focus-visible:bg-paper-2 focus-visible:outline-none disabled:opacity-50';

/**
 * A three-dots button that opens a small list of actions. The list floats over the page (so tables and cards that
 * clip their content do not cut it), closes on outside click, Escape, scroll and resize, and moves with the arrow keys.
 */
export const Menu: React.FC<{ label: string; items: MenuItem[]; trigger?: React.ReactNode; className?: string }> = ({ label, items, trigger, className = '' }) => {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; right: number; up: boolean } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  const close = useCallback(() => {
    setOpen(false);
    button.current?.focus();
  }, []);

  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const r = button.current.getBoundingClientRect();
    const height = list.current?.offsetHeight ?? items.length * 44 + 8;
    const up = r.bottom + height + 8 > window.innerHeight && r.top > height + 8;
    setPos({ top: up ? r.top - 4 : r.bottom + 4, right: Math.max(8, window.innerWidth - r.right), up });
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
    const away = (e: Event) => {
      if (!list.current?.contains(e.target as Node) && !button.current?.contains(e.target as Node)) setOpen(false);
    };
    const hide = () => setOpen(false);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return close();
      if (e.key === 'Tab') return setOpen(false);
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      const all = Array.from(list.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? []);
      const at = all.indexOf(document.activeElement as HTMLElement);
      all[(at + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', key);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [open, close]);

  const choose = (item: MenuItem) => {
    setOpen(false);
    item.onSelect?.();
  };

  return (
    <>
      {trigger ? (
        <button ref={button} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((o) => !o)} className={className}>
          {trigger}
        </button>
      ) : (
        <IconButton ref={button} label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen((o) => !o)} className={className}>
          <MoreVertical className="h-5 w-5" aria-hidden="true" />
        </IconButton>
      )}
      {open &&
        createPortal(
          <div
            ref={list}
            id={id}
            role="menu"
            aria-label={label}
            style={{ position: 'fixed', right: pos?.right ?? 8, top: pos?.up ? undefined : (pos?.top ?? 0), bottom: pos?.up ? window.innerHeight - (pos?.top ?? 0) : undefined, visibility: pos ? 'visible' : 'hidden' }}
            className="z-50 min-w-52 overflow-hidden rounded-md border border-line bg-card py-1 text-ink shadow-[0_14px_36px_-12px_rgba(20,12,6,0.4)]"
          >
            {items.map((item) => {
              const cls = `${ITEM} ${item.danger ? 'text-no' : ''} ${item.separated ? 'border-t border-line' : ''}`;
              return item.href ? (
                <a key={item.label} role="menuitem" href={item.href} target="_blank" rel="noreferrer" className={cls} onClick={() => setOpen(false)}>
                  {item.icon}
                  {item.label}
                </a>
              ) : (
                <button key={item.label} type="button" role="menuitem" disabled={item.disabled} className={cls} onClick={() => choose(item)}>
                  {item.icon}
                  {item.label}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
};
