import { request, type ApiResponse } from './client';
import type { AdminUser } from '../../types/admin';

// The admin auth endpoints return the admin at the top level, not under `data`.
export type AdminAuthResponse = ApiResponse<never> & { admin?: AdminUser };

export const adminAuthApi = {
  async login(credentials: { email: string; password: string }) {
    return request<never>('POST', '/admin/auth/login', credentials) as Promise<AdminAuthResponse>;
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
};
