// Cache zaglavlja za statičke datoteke aplikacije. Datoteke u /assets/ imaju hash u imenu (novi sadržaj = novo ime),
// pa se smiju čuvati godinu dana; slike se mijenjaju rijetko. HTML, service worker i manifesti ostaju bez dugog cachea
// jer se moraju odmah ažurirati.
const YEAR = 31536000;
const WEEK = 604800;

export function staticCacheControl(filePath) {
  const path = String(filePath).replace(/\\/g, '/');
  if (path.includes('/assets/')) return `public, max-age=${YEAR}, immutable`;
  if (/\/(vehicle-icons|vehicle-photos|icons)\//.test(path) && /\.(webp|png|jpe?g|svg)$/i.test(path)) return `public, max-age=${WEEK}`;
  return undefined;
}

/** Za `express.static(dir, staticOptions)` */
export const staticOptions = {
  setHeaders(res, filePath) {
    const cacheControl = staticCacheControl(filePath);
    if (cacheControl) res.setHeader('Cache-Control', cacheControl);
  }
};
