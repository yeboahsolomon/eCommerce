/**
 * Site-wide branding and contact details.
 *
 * Change the platform's name (or contact details) here, or override them per
 * environment in .env.local — e.g. NEXT_PUBLIC_SITE_NAME="AfriMart".
 * The backend has a matching APP_NAME setting for emails and payment notes.
 */

const env = (value: string | undefined, fallback: string) => (value && value.trim() ? value.trim() : fallback);

const name = env(process.env.NEXT_PUBLIC_SITE_NAME, 'GhanaMarket');

export const SITE = {
  name,
  /** Public address of the shop, without a trailing slash (sitemap, search engines) */
  url: env(process.env.NEXT_PUBLIC_SITE_URL, 'http://localhost:3000').replace(/\/+$/, ''),
  /** Single letter used in the square logo mark */
  logoLetter: name.charAt(0).toUpperCase(),
  tagline: env(process.env.NEXT_PUBLIC_SITE_TAGLINE, 'Online Mall'),
  description: env(process.env.NEXT_PUBLIC_SITE_DESCRIPTION, 'Best prices in West Africa'),
  /** Name shown for products sold by the platform itself */
  officialStoreName: `${name} Official` as string,

  contact: {
    email: env(process.env.NEXT_PUBLIC_SUPPORT_EMAIL, 'support@ghanamarket.com'),
    privacyEmail: env(process.env.NEXT_PUBLIC_PRIVACY_EMAIL, 'privacy@ghanamarket.com'),
    phones: env(process.env.NEXT_PUBLIC_SUPPORT_PHONES, '+233 20 000 0000,+233 24 000 0000')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean),
    officeName: 'Drobo Main Head Office',
    address: env(process.env.NEXT_PUBLIC_SUPPORT_ADDRESS, 'Drobo Main Market Road, Jaman South, Bono Region'),
    hours: ['Mon - Sat: 7:00 AM - 8:00 PM', 'Sunday: 9:00 AM - 5:00 PM'],
  },

  /** Social profiles — leave a value empty to hide that icon. */
  social: {
    facebook: process.env.NEXT_PUBLIC_SOCIAL_FACEBOOK || '',
    twitter: process.env.NEXT_PUBLIC_SOCIAL_TWITTER || '',
    instagram: process.env.NEXT_PUBLIC_SOCIAL_INSTAGRAM || '',
    youtube: process.env.NEXT_PUBLIC_SOCIAL_YOUTUBE || '',
  },
} as const;

/** `tel:` href from a display phone number such as "+233 20 000 0000". */
export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, '')}`;
