import { request } from './client';

export interface StoreAnnouncement {
  id: string;
  title: string;
  message: string;
}

/** The announcements meant for this visitor (guest, buyer or seller). */
export function getAnnouncements() {
  return request<StoreAnnouncement[]>('GET', '/announcements');
}
