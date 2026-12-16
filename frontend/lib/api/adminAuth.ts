import { request, type ApiResponse } from './client';
import type { AdminLoginStep, AdminSessionInfo, AdminUser, TwoFactorSetup, TwoFactorStatus } from '../../types/admin';

// The admin auth endpoints return the admin at the top level, not under `data`.
export type AdminAuthResponse<T = never> = ApiResponse<T> & { admin?: AdminUser };

/** Password step: never signs in by itself, it starts the second-factor step. */
export type AdminLoginResponse = ApiResponse<never> & Partial<AdminLoginStep>;

export const adminAuthApi = {
  async login(credentials: { email: string; password: string }) {
    return request<never>('POST', '/admin/auth/login', credentials) as Promise<AdminLoginResponse>;
  },

  /** Second step with an authenticator code, or with a one-time recovery code. */
  async verifyTwoFactor(input: { code: string } | { recoveryCode: string }) {
    return request<{ method: 'totp' | 'recovery'; recoveryCodesRemaining: number }>(
      'POST',
      '/admin/auth/2fa/verify',
      input
    ) as Promise<AdminAuthResponse<{ method: 'totp' | 'recovery'; recoveryCodesRemaining: number }>>;
  },

  /** First sign-in without an authenticator: get the QR code to scan. */
  async startTwoFactorSetup() {
    return request<TwoFactorSetup>('POST', '/admin/auth/2fa/setup');
  },

  /** Confirm the first code; signs in and returns the recovery codes (shown once). */
  async enableTwoFactor(code: string) {
    return request<{ recoveryCodes: string[] }>('POST', '/admin/auth/2fa/enable', { code }) as Promise<
      AdminAuthResponse<{ recoveryCodes: string[] }>
    >;
  },

  async getTwoFactorStatus() {
    return request<TwoFactorStatus>('GET', '/admin/auth/2fa/status');
  },

  async regenerateRecoveryCodes(data: { password: string; code: string }) {
    return request<{ recoveryCodes: string[] }>('POST', '/admin/auth/2fa/recovery-codes', data);
  },

  /** Start moving to a new phone: the QR code to scan. The old phone works until it is confirmed. */
  async startAuthenticatorChange(data: { password: string } & ({ code: string } | { recoveryCode: string })) {
    return request<TwoFactorSetup>('POST', '/admin/auth/2fa/change', data);
  },

  /** Confirm the new phone's first code; returns new recovery codes (shown once). */
  async confirmAuthenticatorChange(code: string) {
    return request<{ recoveryCodes: string[] }>('POST', '/admin/auth/2fa/change/confirm', { code });
  },

  async logout() {
    return request<never>('POST', '/admin/auth/logout');
  },

  async getMe() {
    return request<never>('GET', '/admin/auth/me') as Promise<AdminAuthResponse>;
  },

  async changePassword(data: { currentPassword: string; newPassword: string }) {
    return request<never>('POST', '/admin/auth/change-password', data);
  },

  /** Where this admin account is signed in. */
  async getSessions() {
    return request<AdminSessionInfo[]>('GET', '/admin/auth/sessions');
  },

  async endSession(id: string) {
    return request<null>('DELETE', `/admin/auth/sessions/${id}`);
  },

  async endOtherSessions() {
    return request<{ ended: number }>('DELETE', '/admin/auth/sessions');
  },
};
