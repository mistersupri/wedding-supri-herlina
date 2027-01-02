import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { cmsApi } from '../../../lib/api.js';
import { queryKeys } from '../../../lib/queryKeys.js';
import { PageHeader, Stat } from '../../../components/cms/CmsPage.js';
import { useToast } from '../../../components/cms/Toast.js';
import { Button } from '../../../components/ui/Button.js';
import { Checkbox } from '../../../components/ui/Field.js';
import { CameraRulesPanel } from '../../../components/cms/moments/CameraRulesPanel.js';
import { QrCardPanel } from '../../../components/cms/moments/QrCardPanel.js';
import { FramePanel } from '../../../components/cms/moments/FramePanel.js';
import { PhotoLibrary } from '../../../components/cms/moments/PhotoLibrary.js';

type Tab = 'photos' | 'rules' | 'frame' | 'qr';

const TAB_KEY = 'cms_photo_moments_tab';
const readTab = (): Tab => {
  try {
    const saved = sessionStorage.getItem(TAB_KEY);
    return saved === 'rules' || saved === 'frame' || saved === 'qr' ? saved : 'photos';
  } catch {
    return 'photos';
  }
};

export const CMSPhotoMomentsTab: React.FC = () => {
  const notify = useToast();
  const query = useQuery({ queryKey: queryKeys.cms.photoMoments, queryFn: cmsApi.photoMoments.list });
  const [tab, setTabState] = useState<Tab>(readTab);
  const [includeHidden, setIncludeHidden] = useState(false);
  const moments = query.data || [];
  const pending = moments.filter((m) => m.approved === false).length;

  const setTab = (next: Tab) => {
    setTabState(next);
    try {
      sessionStorage.setItem(TAB_KEY, next);
    } catch {
      // Only remembers the tab for this visit.
    }
  };

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'photos', label: 'Foto tamu', badge: moments.length },
    { id: 'rules', label: 'Aturan kamera' },
    { id: 'frame', label: 'Bingkai acara' },
    { id: 'qr', label: 'Kartu QR' },
  ];

  return (
    <>
      <PageHeader
        title="Photo Moments"
        description="Kamera sekali pakai di HP tamu: look film, efek, bingkai, galeri bersama, dan layar besar."
        actions={
          <>
            <Button variant="secondary" onClick={() => cmsApi.photoMoments.downloadZip(includeHidden).catch((e: Error) => notify(e.message, 'error'))}>
              Unduh semua foto (ZIP)
            </Button>
            <Button variant="secondary" onClick={() => query.refetch()} loading={query.isRefetching}>
              Muat ulang
            </Button>
          </>
        }
      />

      {(() => {
        const guests = new Set(moments.map((m) => m.guestSlug || m.guestName)).size;
        const comments = moments.reduce((n, m) => n + (m.commentsCount || 0), 0);
        return (
          <>
            <p className="mb-4 text-sm text-ink-soft sm:hidden">
              {moments.length} foto · {pending} menunggu · {guests} tamu memotret · {comments} komentar
            </p>
            <div className="mb-6 hidden grid-cols-4 gap-3 sm:grid">
              <Stat label="Foto" value={moments.length} />
              <Stat label="Menunggu dicek" value={pending} />
              <Stat label="Tamu memotret" value={guests} />
              <Stat label="Komentar" value={comments} />
            </div>
          </>
        );
      })()}

      <div role="tablist" aria-label="Bagian Photo Moments" className="mb-6 flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((t) => (
          <button
            key={t.id}
            id={`pm-tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            aria-controls={`pm-panel-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`-mb-px inline-flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-4 text-[15px] font-semibold ${tab === t.id ? 'border-primary text-ink' : 'border-transparent text-ink-soft hover:text-ink'}`}
          >
            {t.label}
            {t.badge !== undefined && <span className="rounded-full bg-paper-2 px-2 py-0.5 text-xs">{t.badge}</span>}
            {t.id === 'photos' && pending > 0 && <span className="rounded-full bg-maybe-bg px-2 py-0.5 text-xs text-maybe">{pending} menunggu</span>}
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`pm-panel-${tab}`} aria-labelledby={`pm-tab-${tab}`}>
        {tab === 'photos' && (
          <>
            <PhotoLibrary moments={moments} loading={query.isLoading} error={query.isError} onRetry={() => query.refetch()} />
            <div className="mt-6 border-t border-line pt-4">
              <Checkbox label="ZIP juga memuat foto yang disembunyikan" checked={includeHidden} onChange={(e) => setIncludeHidden(e.target.checked)} />
            </div>
          </>
        )}
        {tab === 'rules' && <CameraRulesPanel />}
        {tab === 'frame' && <FramePanel />}
        {tab === 'qr' && <QrCardPanel />}
      </div>
    </>
  );
};
