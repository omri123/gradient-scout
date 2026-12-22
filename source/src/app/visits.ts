import { counterEndpoint, PUBLIC_HOST } from '../config';

/**
 * Address of the image that counts one visit, or null when this visit should not be counted.
 * It carries a fixed page name and the site that linked here (its origin only), and nothing from the project.
 * Parameters: https://www.goatcounter.com/help/pixel
 */
export function visitUrl(
  account: string,
  visit: { host: string; referrer: string; automated: boolean },
): string | null {
  if (!account || visit.automated || visit.host !== PUBLIC_HOST) return null;
  const query = new URLSearchParams({ p: '/gradient-scout' });
  if (URL.canParse(visit.referrer)) {
    const from = new URL(visit.referrer);
    if (/^https?:$/.test(from.protocol) && from.host !== PUBLIC_HOST) query.set('r', from.origin);
  }
  return `${counterEndpoint(account)}?${query}`;
}

export function countVisit(account: string): void {
  const url = visitUrl(account, {
    host: location.host,
    referrer: document.referrer,
    automated: navigator.webdriver,
  });
  if (!url) return;
  const image = new Image();
  image.referrerPolicy = 'no-referrer';
  image.src = url;
}
