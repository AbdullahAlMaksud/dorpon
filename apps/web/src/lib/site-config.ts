export const siteName = 'দর্পণ';
export const siteTagline = 'বিশ্বের খবর সহজ বাংলায়';
export const siteTitle = siteName + ' - ' + siteTagline;
export const siteDescription = 'দর্পণে পড়ুন বিজ্ঞানের সর্বশেষ খবর আর ইতিহাস, সংস্কৃতি ও দৈনন্দিন জীবনের জানা-অজানা। প্রতিটি লেখার সঙ্গে থাকছে তথ্যসূত্র।';

const configuredUrl = new URL(process.env.SITE_URL ?? 'http://localhost:3000');
if (!['http:', 'https:'].includes(configuredUrl.protocol) || configuredUrl.username || configuredUrl.password) {
  throw new Error('SITE_URL must be an HTTP(S) URL without credentials');
}
export const siteUrl = configuredUrl.origin;
export const isIndexable = Boolean(process.env.SITE_URL) && configuredUrl.hostname !== 'localhost' && process.env.VERCEL_ENV !== 'preview' && process.env.NODE_ENV === 'production';
export const socialImage = { url: '/brand/social-cover.png', width: 1200, height: 630, alt: siteTitle };

export function isReaderOrigin(request: Request) {
  const origin = request.headers.get('origin');
  // Next may normalize the request URL to localhost when the browser uses 127.0.0.1.
  if (process.env.SITE_URL && request.headers.get('host') === configuredUrl.host) {
    return origin === siteUrl;
  }
  return origin === new URL(request.url).origin;
}

export function siteHref(path: string) {
  return new URL(path, siteUrl).href;
}
