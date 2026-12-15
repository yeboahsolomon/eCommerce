'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Megaphone, X } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { getAnnouncements } from '@/lib/api/announcements';

const STORAGE_KEY = 'dismissed-announcements';
const MAX_REMEMBERED = 50;

// Storage can be blocked (private browsing); the banner then comes back on reload.
function readDismissed(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function saveDismissed(ids: string[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Nothing to do.
  }
}

/** The newest announcement this visitor hasn't closed. Rendered only in the browser. */
export default function AnnouncementBanner() {
  const { user, isLoading } = useAuth();
  const [dismissed, setDismissed] = useState(readDismissed);
  const { data } = useQuery({
    queryKey: ['announcements', user?.id ?? 'guest'],
    queryFn: async () => (await getAnnouncements()).data ?? [],
    enabled: !isLoading,
    staleTime: 5 * 60 * 1000,
  });

  const current = data?.find((announcement) => !dismissed.includes(announcement.id));
  if (!current) return null;

  const dismiss = () => {
    const next = [...dismissed, current.id].slice(-MAX_REMEMBERED);
    setDismissed(next);
    saveDismissed(next);
  };

  return (
    <section aria-label="Announcement" className="bg-blue-50 border-b border-blue-200 text-blue-950">
      <div className="max-w-store mx-auto px-4 py-2.5 flex items-start gap-3">
        <Megaphone className="w-4 h-4 mt-0.5 flex-shrink-0 text-blue-600" aria-hidden="true" />
        <div className="flex-1 min-w-0 text-sm leading-relaxed break-words">
          <strong className="font-semibold">{current.title}</strong>
          <p className="whitespace-pre-line text-blue-900 max-h-32 overflow-y-auto">{current.message}</p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label={`Close announcement: ${current.title}`}
          className="p-2 -m-1 rounded-md text-blue-700 hover:bg-blue-100 transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </section>
  );
}
