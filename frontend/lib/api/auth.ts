import { request } from './client';
import type { User, RegisterData } from '../../types';

export const authApi = {
  async register(data: RegisterData) {
    return request<{ user: User }>('POST', '/auth/register', data);
  },

  async login(email: string, password: string, rememberMe?: boolean) {
    return request<{ user: User }>('POST', '/auth/login', { email, password, rememberMe });
  },

  async googleLogin(credential: string) {
    return request<{ user: User }>('POST', '/auth/google', { credential });
  },

  async logout() {
    return request<null>('POST', '/auth/logout');
  },

  async resendVerification() {
    return request<null>('POST', '/auth/resend-verification');
  },

  /** Session check that never 401s: returns { user: null } for guests and silently renews expired sessions. */
  async getSession() {
    return request<{ user: User | null }>('GET', '/auth/session');
  },

  async getProfile() {
    return request<{ user: User }>('GET', '/auth/me');
  },

  async updateProfile(data: Partial<User>) {
    return request<{ user: User }>('PUT', '/auth/me', data);
  },

  async forgotPassword(email: string) {
    return request<null>('POST', '/auth/forgot-password', { email });
  },

  async resetPassword(token: string, newPassword: string) {
    return request<null>('POST', '/auth/reset-password', { token, newPassword });
  },

  /** Send a verification code to this number over WhatsApp. */
  async sendPhoneCode(phone: string) {
    return request<{ phone: string; sent: boolean; resendInSeconds: number }>('POST', '/user/phone/send-code', { phone });
  },

  /** The right code saves the number on the account as verified. */
  async verifyPhone(phone: string, code: string) {
    return request<{ phone: string; phoneVerified: boolean }>('POST', '/user/phone/verify', { phone, code });
  },

  /** Signs the person out on their other devices. */
  async changePassword(currentPassword: string, newPassword: string) {
    return request<null>('POST', '/auth/change-password', { currentPassword, newPassword });
  },

  /** A copy of everything we hold about the signed-in person. */
  async exportMyData() {
    return request<Record<string, unknown>>('GET', '/user/export');
  },

  /** How to confirm a deletion, and what has to be settled first. */
  async getDeletionStatus() {
    return request<{ hasPassword: boolean; blockers: string[] }>('GET', '/user/deletion-status');
  },

  async deleteAccount(proof: { password: string } | { googleCredential: string }) {
    return request<null>('POST', '/user/delete', proof);
  },
};
