import { create } from 'zustand';
import { api } from '@/lib/api';
import { User,RegisterData } from '@/types';

interface AuthState {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  /** True after a signed-in session could not be renewed (cleared on next login). */
  sessionExpired: boolean;
  
  // Actions
  login: (email: string, password: string, rememberMe?: boolean) => Promise<{ success: boolean; message?: string; otpRequired?: boolean; preAuthToken?: string; user?: User }>;
  verifyAdminOtp: (preAuthToken: string, firebaseIdToken: string) => Promise<{ success: boolean; message?: string }>;
  googleLogin: (credential: string) => Promise<{ success: boolean; message?: string }>;
  register: (data: RegisterData) => Promise<{ success: boolean; message?: string }>;
  logout: () => Promise<void>;
  updateProfile: (data: Partial<User>) => Promise<{ success: boolean; message?: string }>;
  /** silent: re-check without flipping isLoading (used when a tab regains focus). */
  checkAuth: (options?: { silent?: boolean }) => Promise<void>;
  setUser: (user: User | null) => void;
  /** Returns true if a signed-in user was just signed out by an expired session. */
  markSessionExpired: () => boolean;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: null,
  isLoading: true,
  isAuthenticated: false,
  sessionExpired: false,

  setUser: (user) => set({ user, isAuthenticated: !!user }),

  checkAuth: async ({ silent = false } = {}) => {
    if (!silent) set({ isLoading: true });
    try {
      // /auth/session returns { user: null } for guests (no 401 noise) and
      // renews an expired access token from the refresh cookie when possible.
      const response = await api.getSession();
      if (response.success && response.data?.user) {
        set({ user: response.data.user, isAuthenticated: true });
      } else if (response.success) {
        set({ user: null, isAuthenticated: false });
      } else if (!silent) {
        // Backend unreachable — treat as signed out for now
        set({ user: null, isAuthenticated: false });
      }
    } catch {
      if (!silent) set({ user: null, isAuthenticated: false });
    } finally {
      if (!silent) set({ isLoading: false });
    }
  },

  markSessionExpired: () => {
    if (!get().isAuthenticated) return false;
    set({ user: null, isAuthenticated: false, sessionExpired: true });
    return true;
  },

  login: async (email, password, rememberMe) => {
    try {
      const response = await api.login(email, password, rememberMe);
      if (response.success && response.data) {
        if (response.data.otpRequired) {
          return { success: true, otpRequired: true, preAuthToken: response.data.preAuthToken, user: response.data.user };
        }
        set({ user: response.data.user, isAuthenticated: true, sessionExpired: false });
        return { success: true };
      }
      return { success: false, message: response.message || 'Login failed' };
    } catch (error) {
      return { success: false, message: error instanceof Error ? error.message : 'An error occurred' };
    }
  },

  verifyAdminOtp: async (preAuthToken, firebaseIdToken) => {
    try {
      const response = await api.verifyAdminOtp(preAuthToken, firebaseIdToken);
      if (response.success && response.data) {
        set({ user: response.data.user, isAuthenticated: true, sessionExpired: false });
        return { success: true };
      }
      return { success: false, message: response.message || 'OTP verification failed' };
    } catch (error) {
      return { success: false, message: error instanceof Error ? error.message : 'An error occurred' };
    }
  },

  googleLogin: async (credential) => {
    try {
      const response = await api.googleLogin(credential);
      if (response.success && response.data) {
        set({ user: response.data.user, isAuthenticated: true, sessionExpired: false });
        return { success: true };
      }
      return { success: false, message: response.message || 'Google login failed' };
    } catch (error) {
      return { success: false, message: error instanceof Error ? error.message : 'An error occurred' };
    }
  },

  register: async (data) => {
    try {
      const response = await api.register(data);
      if (response.success && response.data) {
        set({ user: response.data.user, isAuthenticated: true, sessionExpired: false });
        return { success: true };
      }
      return { success: false, message: response.message || 'Registration failed' };
    } catch (error) {
      return { success: false, message: error instanceof Error ? error.message : 'An error occurred' };
    }
  },

  logout: async () => {
    try {
      await api.logout();
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      set({ user: null, isAuthenticated: false });
    }
  },

  updateProfile: async (data) => {
    try {
      const response = await api.updateProfile(data);
      if (response.success && response.data) {
        // Merge so fields the endpoint doesn't return (e.g. addresses) are kept
        set((state) => ({ user: state.user ? { ...state.user, ...response.data!.user } : response.data!.user }));
        return { success: true };
      }
      return { success: false, message: response.message };
    } catch {
      return { success: false };
    }
  },
}));
