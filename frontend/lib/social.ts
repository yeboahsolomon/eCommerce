export const SOCIAL_SITES = {
  instagram: { label: 'Instagram', host: 'instagram.com/' },
  facebook: { label: 'Facebook', host: 'facebook.com/' },
  twitter: { label: 'X (Twitter)', host: 'x.com/' },
} as const;

export type SocialSite = keyof typeof SOCIAL_SITES;

/** "@shop", "shop" and "https://instagram.com/shop/" all become "shop" (the API does the same). */
export const socialHandle = (value: string) =>
  value
    .trim()
    .replace(/^(https?:\/\/)?([\w-]+\.)*(instagram|facebook|twitter|x)\.com\//i, '')
    .replace(/^@/, '')
    .replace(/[/?#].*$/, '');

export const socialUrl = (site: SocialSite, value: string) => `https://${SOCIAL_SITES[site].host}${encodeURIComponent(socialHandle(value))}`;
