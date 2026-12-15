import { create } from 'zustand';
import { adminAuthApi } from '@/lib/api/adminAuth';
import type { AdminUser } from '@/types/admin';

interface AdminAuthState {
  admin: AdminUser | null;
  isLoading: boolean;
  isAuthenticated: boolean;

  // Actions
  /**
   * The password step. It never signs in by itself: on success the caller
   * goes on to the authenticator step (`setupRequired` = enrol one first).
   */
  login: (email: string, password: string) => Promise<{ success: boolean; setupRequired?: boolean; message?: string }>;
  /** Record a completed sign-in (after the second factor passed). */
  setSignedIn: (admin: AdminUser) => void;
  logout: () => Promise<void>;
  checkAuth: () => Promise<void>;
}

export const useAdminAuthStore = create<AdminAuthState>((set) => ({
  admin: null,
  isLoading: true,
  isAuthenticated: false,

  checkAuth: async () => {
    set({ isLoading: true });
    const response = await adminAuthApi.getMe();
    if (response.success && response.admin) {
      set({ admin: response.admin, isAuthenticated: true, isLoading: false });
    } else if (response.status === 401) {
      set({ admin: null, isAuthenticated: false, isLoading: false });
    } else {
      // The server is busy or unreachable, which says nothing about the
      // session. proxy.ts let the page open, so stay; each request is still
      // checked by the API.
      set({ isAuthenticated: true, isLoading: false });
    }
  },

  login: async (email, password) => {
    try {
      const response = await adminAuthApi.login({ email, password });
      if (response.success && response.twoFactorRequired) {
        return { success: true, setupRequired: response.setupRequired === true };
      }
      return { success: false, message: response.message || 'Login failed' };
    } catch (error) {
      return { success: false, message: error instanceof Error ? error.message : 'An error occurred' };
    }
  },

  setSignedIn: (admin) => {
    set({ admin, isAuthenticated: true, isLoading: false });
  },

  logout: async () => {
    try {
      await adminAuthApi.logout();
    } catch (error) {
      console.error('Admin logout error:', error);
    } finally {
      set({ admin: null, isAuthenticated: false });
    }
  },
}));
