// Obavijesti o smetnjama iz GTFS-Realtime feeda (FeedEntity.alert) pretvaraju se u "bulletin" oblik koji sučelje
// već prikazuje uz admin najave. Ako feed nema alerts, popis je prazan i ništa se ne prikazuje.

const EFFECT_DETOUR = 4;
// Dodatna vožnja i "bez učinka" nisu upozorenje
const INFO_EFFECTS = new Set([5, 10]);
const MAX_ALERTS = 20;
const MAX_TEXT = 500;
const FALLBACK_LIFETIME_MS = 30 * 60_000;

function translated(value, language) {
  const list = Array.isArray(value?.translation) ? value.translation : [];
  const clean = list.filter(item => typeof item?.text === 'string' && item.text.trim());
  const match = clean.find(item => String(item.language || '').toLowerCase().startsWith(language));
  return (match ?? (language === 'hr' ? clean[0] : undefined))?.text.trim() ?? '';
}

function seconds(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number * 1000 : 0;
}

function join(header, description) {
  return (description && description !== header ? `${header} — ${description}` : header).slice(0, MAX_TEXT);
}

/**
 * @param entities GTFS-RT FeedEntity[] (samo oni s `alert` se obrađuju)
 * @param routesById Map route_id -> redak iz routes.txt (za kratko ime linije)
 */
export function parseServiceAlerts(entities, { now = Date.now(), routesById = new Map() } = {}) {
  const alerts = [];
  const seen = new Set();
  for (const entity of entities ?? []) {
    const alert = entity?.alert;
    if (!alert) continue;

    const periods = Array.isArray(alert.activePeriod) ? alert.activePeriod : [];
    const ranges = periods.map(period => ({ start: seconds(period.start), end: seconds(period.end) }));
    const active = ranges.length === 0 || ranges.some(range => range.start <= now && (range.end === 0 || range.end > now));
    if (!active) continue;

    const header = translated(alert.headerText, 'hr');
    const text = join(header, translated(alert.descriptionText, 'hr'));
    if (!text) continue;
    const textEn = join(translated(alert.headerText, 'en'), translated(alert.descriptionText, 'en'));

    const lines = [...new Set((Array.isArray(alert.informedEntity) ? alert.informedEntity : [])
      .map(informed => String(informed?.routeId ?? '').trim())
      .filter(Boolean)
      .map(routeId => String(routesById.get(routeId)?.route_short_name ?? routeId)))].slice(0, 10);

    const current = ranges.find(range => range.start <= now && (range.end === 0 || range.end > now));
    const id = `rt-${String(entity.id || alerts.length)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    alerts.push({
      _id: id,
      kind: Number(alert.effect) === EFFECT_DETOUR ? 'detour' : 'announcement',
      audience: 'zet',
      level: INFO_EFFECTS.has(Number(alert.effect)) ? 'info' : 'warning',
      line: lines.length === 1 ? lines[0] : null,
      lines,
      text,
      textEn: textEn === text ? '' : textEn,
      startsAt: new Date(current?.start || now),
      // Alert se svaki put čita iz svježeg feeda; bez kraja vrijedi do idućeg čitanja
      expiresAt: new Date(current?.end || now + FALLBACK_LIFETIME_MS),
      source: 'zet-feed'
    });
    if (alerts.length >= MAX_ALERTS) break;
  }
  return alerts;
}
