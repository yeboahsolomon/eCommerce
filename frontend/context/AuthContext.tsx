'use client';

import { useEffect, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { useAuthStore } from '@/store/useAuthStore';
import { setSessionExpiredHandler } from '@/lib/axios';
import { currentPath, loginHref } from '@/lib/auth-redirect';

/** Re-check the session when a tab regains focus after at least this long. */
const REVALIDATE_AFTER_MS = 5 * 60 * 1000;

export function AuthProvider({ children }: { children: ReactNode }) {
  const checkAuth = useAuthStore((state) => state.checkAuth);
  const markSessionExpired = useAuthStore((state) => state.markSessionExpired);
  const router = useRouter();

  useEffect(() => {
    checkAuth();
  }, [checkAuth]);

  // A signed-in session that can no longer be renewed: sign out locally and
  // send the user to log in, returning them to this exact page afterwards.
  useEffect(() => {
    setSessionExpiredHandler(() => {
      if (!markSessionExpired()) return; // guests don't get redirected
      const here = currentPath();
      if (here.startsWith('/auth/')) return;
      toast.info('Your session has expired. Please sign in to continue where you left off.');
      router.push(loginHref(here, 'expired'));
    });
    return () => setSessionExpiredHandler(null);
  }, [markSessionExpired, router]);

  // Coming back to an idle tab: quietly renew (or detect) the session.
  useEffect(() => {
    let hiddenAt = 0;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (hiddenAt && Date.now() - hiddenAt > REVALIDATE_AFTER_MS) {
        const wasSignedIn = useAuthStore.getState().isAuthenticated;
        checkAuth({ silent: true }).then(() => {
          if (wasSignedIn && !useAuthStore.getState().isAuthenticated) {
            useAuthStore.setState({ sessionExpired: true });
            const here = currentPath();
            toast.info('You were signed out while away.', {
              action: { label: 'Sign in', onClick: () => router.push(loginHref(here, 'expired')) },
            });
          }
        });
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, [checkAuth, router]);

  return <>{children}</>;
}

export function useAuth() {
  return useAuthStore();
}
