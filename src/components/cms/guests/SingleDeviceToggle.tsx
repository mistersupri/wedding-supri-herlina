import React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Smartphone } from 'lucide-react';
import { cmsApi } from '../../../lib/api.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { useToast } from '../Toast.js';

/** The couple's switch for the single-device rule: a guest's personal invitation opens on one device only, or on any. */
export const SingleDeviceToggle: React.FC<{ onChanged: () => void }> = ({ onChanged }) => {
  const client = useQueryClient();
  const notify = useToast();
  const { data } = useQuery({ queryKey: queryKeys.cms.theme, queryFn: cmsApi.theme.get });
  const save = useMutation({
    mutationFn: (singleDevice: boolean) => cmsApi.theme.save({ singleDevice }),
    onSuccess: (saved) => {
      client.setQueryData(queryKeys.cms.theme, saved);
      onChanged();
      notify(saved.singleDevice ? 'Undangan tamu kini hanya bisa dibuka di 1 perangkat.' : 'Undangan tamu kini bisa dibuka di banyak perangkat.');
    },
    onError: (err: Error) => notify(err.message, 'error'),
  });
  if (!data) return null;
  const on = data.singleDevice === true;
  return (
    <div className="mb-6 flex items-start gap-3 rounded-md border border-line bg-card p-4">
      <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-prada-ink" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold" id="single-device-label">
          Satu perangkat per tamu
        </p>
        <p className="mt-0.5 text-sm text-ink-soft">
          {on
            ? 'Menyala: undangan pribadi hanya terbuka di perangkat pertama yang membukanya. Perangkat lain ditolak sampai Anda mereset perangkat tamu itu (menu ⋮ di daftar).'
            : 'Mati: tamu bisa membuka undangannya dari beberapa perangkat sekaligus.'}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby="single-device-label"
        disabled={save.isPending}
        onClick={() => save.mutate(!on)}
        className={`relative mt-0.5 h-7 w-12 shrink-0 rounded-full transition-colors ${on ? 'bg-primary' : 'bg-field'}`}
      >
        <span className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-5' : ''}`} />
      </button>
    </div>
  );
};
