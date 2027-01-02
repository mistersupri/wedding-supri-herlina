import React from 'react';
import { Button } from '../../ui/Button.js';

/** Sticks to the bottom of the screen while a form has unsaved changes, so saving is never out of reach. */
export const SaveBar: React.FC<{ dirty: boolean; saving: boolean; onSave: () => void; onDiscard: () => void }> = ({ dirty, saving, onSave, onDiscard }) =>
  dirty ? (
    <div role="region" aria-label="Perubahan belum disimpan" className="sticky bottom-3 z-20 mt-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-field bg-card px-4 py-3 shadow-lg">
      <p className="text-sm font-semibold">Ada perubahan yang belum disimpan.</p>
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={onDiscard} disabled={saving}>
          Batalkan
        </Button>
        <Button size="sm" onClick={onSave} loading={saving}>
          Simpan
        </Button>
      </div>
    </div>
  ) : null;
