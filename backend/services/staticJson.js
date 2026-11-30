import { gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

// Odgovori koji se mijenjaju najviše jednom dnevno (trase, stajališta, linije).
// Tijelo se serijalizira i gzipa jednom po podatku, a ne pri svakom zahtjevu; uz ETag klijent
// dobiva 304 bez tijela, a Cache-Control dopušta pregledniku i CDN-u da ga čuvaju.
export const STATIC_CACHE_CONTROL = 'public, max-age=600, s-maxage=3600, stale-while-revalidate=86400';

const cache = new WeakMap();

function prepare(payload) {
  let entry = cache.get(payload);
  if (!entry) {
    const body = Buffer.from(JSON.stringify(payload));
    entry = {
      body,
      gzip: gzipSync(body),
      etag: `"${createHash('sha1').update(body).digest('base64url')}"`
    };
    cache.set(payload, entry);
  }
  return entry;
}

function matchesEtag(header, etag) {
  if (!header) return false;
  return header.split(',').some(value => {
    const candidate = value.trim();
    return candidate === '*' || candidate.replace(/^W\//, '') === etag;
  });
}

/**
 * Šalje `payload` (isti objekt = isti keš) kao JSON s ETag-om i Cache-Control-om.
 * Predaj samo potpune podatke: privremeni odgovori ("nije učitano") ne smiju se keširati.
 */
export function sendStaticJson(req, res, payload, cacheControl = STATIC_CACHE_CONTROL) {
  const { body, gzip, etag } = prepare(payload);
  res.set({ 'Cache-Control': cacheControl, ETag: etag, Vary: 'Accept-Encoding' });
  if (matchesEtag(req.headers['if-none-match'], etag)) return res.status(304).end();
  res.type('application/json');
  if (req.acceptsEncodings('gzip')) {
    res.set('Content-Encoding', 'gzip');
    return res.send(gzip);
  }
  return res.send(body);
}
