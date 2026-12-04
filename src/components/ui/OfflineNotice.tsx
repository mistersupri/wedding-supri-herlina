import React, { useEffect, useState } from 'react';
import { registerServiceWorker } from '../../offline/register.js';

/**
 * Tells guests when a newer version is ready. There is no "you are offline" banner: the invitation looks and works the same
 * offline, and a banner at the top would cover the close button of full-screen viewers.
 */
export const OfflineNotice: React.FC = () => {
  const [apply, setApply] = useState<(() => void) | null>(null);

  useEffect(() => {
    registerServiceWorker((fn) => setApply(() => fn));
  }, []);

  // A waiting update is applied while the page is out of sight (the guest switched app or tab), so it never reloads under their finger
  // and the next visit already runs the new version, which is what saves the videos and music for offline.
  useEffect(() => {
    if (!apply) return;
    const onHide = () => document.visibilityState === 'hidden' && apply();
    document.addEventListener('visibilitychange', onHide);
    return () => document.removeEventListener('visibilitychange', onHide);
  }, [apply]);

  if (!apply) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-40 flex flex-col items-center gap-2 p-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
      {apply && (
        <p role="status" className="pointer-events-auto flex max-w-md items-center gap-3 rounded-md bg-deep px-4 py-2.5 text-sm text-on-deep shadow-lg">
          <span>Versi baru undangan tersedia.</span>
          <button type="button" onClick={apply} className="min-h-9 rounded-sm bg-on-deep px-3 font-semibold text-deep">
            Muat ulang
          </button>
        </p>
      )}
    </div>
  );
};
