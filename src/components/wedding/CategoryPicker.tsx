import React, { useId, useMemo, useRef, useState } from 'react';
import { Search } from 'lucide-react';
import type { CategoryLinkInfo, GuestAccessVerification } from '@shared/types';

/**
 * Shown when an invitation is opened from a category link: the visitor finds their own name in a searchable
 * list of that category's guests and continues as that guest.
 */
export const CategoryPicker: React.FC<{
  names: string;
  category: CategoryLinkInfo;
  onPick: (guestId: string) => Promise<GuestAccessVerification>;
}> = ({ names, category, onPick }) => {
  const listId = useId();
  const [text, setText] = useState('');
  const [chosen, setChosen] = useState<{ id: string; name: string } | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  const matches = useMemo(() => {
    const q = text.trim().toLowerCase();
    return (q ? category.guests.filter((g) => g.name.toLowerCase().includes(q)) : category.guests).slice(0, 60);
  }, [text, category.guests]);

  const choose = (g: { id: string; name: string }) => {
    setChosen(g);
    setText(g.name);
    setOpen(false);
    setError('');
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(matches.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter' && open && matches[active]) {
      e.preventDefault();
      choose(matches[active]);
    } else if (e.key === 'Escape') setOpen(false);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chosen || busy) return;
    setBusy(true);
    setError('');
    const res = await onPick(chosen.id);
    setBusy(false);
    if (!res.isValid) setError(res.message || 'Nama ini belum bisa dipakai. Coba lagi.');
  };

  return (
    <main className="flex min-h-dvh items-center justify-center bg-[#f4ecde] px-5 py-10 text-[#3b2e25]">
      <form onSubmit={submit} className="w-full max-w-md rounded-md bg-white/75 p-7 shadow">
        <p className="text-sm font-semibold tracking-wide">Undangan pernikahan {names}</p>
        <h1 className="mt-2 font-display text-2xl leading-tight">Siapa Anda?</h1>
        <p className="mt-2 text-[15px] leading-relaxed">
          Cari dan pilih nama Anda dari daftar tamu <b>{category.name}</b>.
        </p>

        <div className="relative mt-5">
          <label htmlFor={`${listId}-in`} className="sr-only">
            Nama Anda
          </label>
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 opacity-60" aria-hidden="true" />
          <input
            id={`${listId}-in`}
            ref={inputRef}
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && matches[active] ? `${listId}-${matches[active].id}` : undefined}
            autoComplete="off"
            value={text}
            placeholder="Ketik nama Anda"
            onChange={(e) => {
              setText(e.target.value);
              setChosen(null);
              setOpen(true);
              setActive(0);
            }}
            onFocus={() => setOpen(true)}
            onKeyDown={onKey}
            className="h-12 w-full rounded-sm border border-[#3b2e25]/30 bg-white pr-3 pl-9 text-base outline-none focus:border-[#3b2e25]"
          />
          {open && (
            <ul id={listId} role="listbox" aria-label="Daftar nama" className="absolute z-10 mt-1 max-h-64 w-full overflow-auto rounded-sm border border-[#3b2e25]/20 bg-white shadow-lg">
              {matches.length === 0 ? (
                <li className="px-3 py-3 text-sm opacity-70">Nama tidak ditemukan. Periksa ejaannya, atau hubungi mempelai.</li>
              ) : (
                matches.map((g, i) => (
                  <li
                    key={g.id}
                    id={`${listId}-${g.id}`}
                    role="option"
                    aria-selected={chosen?.id === g.id}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      choose(g);
                    }}
                    onMouseEnter={() => setActive(i)}
                    className={`cursor-pointer px-3 py-3 text-[15px] ${i === active ? 'bg-[#f1e5d1]' : ''}`}
                  >
                    {g.name}
                  </li>
                ))
              )}
            </ul>
          )}
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm text-[#9b2c2c]">
            {error}
          </p>
        )}
        <button
          type="submit"
          disabled={!chosen || busy}
          className="mt-5 inline-flex h-12 w-full items-center justify-center rounded-sm bg-[#3b2e25] font-semibold text-[#f8f2e8] disabled:opacity-50"
        >
          {busy ? 'Memeriksa…' : 'Buka undangan'}
        </button>
      </form>
    </main>
  );
};
