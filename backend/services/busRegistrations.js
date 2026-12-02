import { fetchFeed } from './gtfsArchive.js';

export const busFleetSource = 'https://autobusi.org/forum/index.php?topic=3819.0';
const source = new URL(busFleetSource);
const depotPosts = [
  ['29388', 'Podsused'],
  ['29389', 'Dubrava'],
  ['226485', 'Velika Gorica']
];
const postsPattern = /<div\b[^>]*\bclass="inner"[^>]*\bdata-msgid="(\d+)"[^>]*>/gi;
const rowPattern = /^(\d{1,8})\s*[-–—]{2,3}\s*([A-ZČĆĐŠŽ]{2}-\d{3,4}-[A-ZČĆĐŠŽ]{1,2})(?=\s|$)/u;

export function parseBusFleet(html) {
  const posts = [...html.matchAll(postsPattern)];
  const fleet = new Map();
  const plateOwners = new Map();
  const ambiguous = new Set();

  for (const [id, depot] of depotPosts) {
    const index = posts.findIndex(post => post[1] === id);
    if (index === -1) return null;
    const post = posts[index];
    const lines = html.slice(post.index + post[0].length, posts[index + 1]?.index ?? html.length)
      .replace(/<br\s*\/?>|<\/p>/gi, '\n')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;|&#160;|&#xA0;/gi, ' ')
      .replace(/&(?:apos|rsquo|#39|#8217|#x27|#x2019);/gi, "'")
      .replace(/&amp;/gi, '&')
      .split(/\r?\n/).map(line => line.trim());

    const heading = lines.findIndex(line => /^garažni broj\s*[-–—]+\s*(tablica|registracija)\b/i.test(line));
    if (heading === -1) return null;
    let found = false;
    for (const line of lines.slice(heading + 1)) {
      if (/^(?:prijevoz osoba|reklame\b|\*\s*označeni|-{10,})/i.test(line)) break;
      // A leading asterisk identifies an unregistered vehicle in the forum.
      const row = rowPattern.exec(line);
      if (!row) continue;
      const [, garage, registrationNumber] = row;
      // Drop the vehicle's history ("- ex Wiener Linien 8853"); the admin catalogue stores at most 80 characters.
      const model = line.slice(row[0].length).split(/\s+[-–—]{2,3}\s+/u).slice(1)
        .find(part => part && !/^ex\b/i.test(part))?.split(/\s+[-–—]\s*ex\b/iu)[0].trim().slice(0, 80) || null;
      found = true;
      const previous = fleet.get(garage);
      if (previous && previous.registrationNumber !== registrationNumber) ambiguous.add(garage);
      if (plateOwners.has(registrationNumber) && plateOwners.get(registrationNumber) !== garage) {
        ambiguous.add(garage);
        ambiguous.add(plateOwners.get(registrationNumber));
      }
      fleet.set(garage, {
        registrationNumber,
        depot: previous && previous.depot !== depot ? null : depot,
        model: previous && previous.model !== model ? null : model
      });
      plateOwners.set(registrationNumber, garage);
    }
    if (!found) return null;
  }

  for (const garage of ambiguous) fleet.delete(garage);
  return fleet;
}

/** The admin autofill answer for one garage number. */
export function busLookupResult(garage, entry) {
  return entry ? { garageNumber: garage, model: entry.model, depot: entry.depot,
    registrationNumber: entry.registrationNumber, source: busFleetSource } : null;
}

const hour = 3600_000;
let fleet = new Map();
let freshAt = 0;
let retryAt = 0;
let pending;

export async function getBusFleetEntry(garage) {
  if (Date.now() >= retryAt && !pending) {
    pending = (async () => {
      try {
        const response = await fetchFeed(source, {
          allowedOrigin: source.origin, maxBytes: 512 * 1024, timeout: 3500,
          headers: { 'User-Agent': 'Transitly/1.0 (+https://transitly.eu)', Accept: 'text/html' }
        });
        if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) throw new Error('Invalid forum response');
        const next = parseBusFleet(await response.text());
        if (!next?.size) throw new Error('Invalid forum fleet list');
        fleet = next;
        freshAt = Date.now();
        retryAt = freshAt + 6 * hour;
      } catch {
        retryAt = Date.now() + hour / 2;
      } finally {
        pending = undefined;
      }
    })();
  }
  if (Date.now() - freshAt >= 48 * hour) await pending;
  if (Date.now() - freshAt >= 48 * hour) return null;
  return fleet.get(garage) ?? null;
}
