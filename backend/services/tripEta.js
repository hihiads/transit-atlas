// Procjena dolaska vozila na stanice koje ga još čekaju.
// Redoslijed izvora: predviđanje za stanicu iz ZET-ovog TripUpdatea, zatim kašnjenje (zadnje poznato za
// prethodnu stanicu ili za cijelu vožnju), a bez podataka uživo vozni red. Kad vozilo bez podataka uživo
// kasni za voznim redom (planirano vrijeme sljedeće stanice je prošlo), to kašnjenje se prenosi na ostale stanice.

const SKIPPED = 1;
const NO_DATA = 2;

/**
 * @param {object} input
 * @param {{ id: string, sequence: number, status: string }[]} input.stops stanice vožnje redom
 * @param {Map<number, number>} input.scheduled planirano vrijeme (epoch ms) po rednom broju stanice
 * @param {(stopId: string) => ({ timestamp: number | null, delay: number | null, scheduleRelationship: number } | undefined)} input.stopUpdate
 * @param {number | null | undefined} input.tripDelay kašnjenje vožnje u sekundama, ako je poznato
 * @param {number} input.now
 */
export function tripStopEtas({ stops, scheduled, stopUpdate, tripDelay, now }) {
  let delay = Number.isFinite(tripDelay) ? tripDelay : null;
  let delaySource = delay === null ? null : 'live';
  return stops.map(stop => {
    if (stop.status === 'passed') return { ...stop, eta: null, etaSource: null };
    const planned = scheduled.get(stop.sequence) ?? null;
    const update = stopUpdate(stop.id);
    if (update?.scheduleRelationship === SKIPPED) return { ...stop, eta: null, etaSource: 'skipped' };

    let eta = null;
    let etaSource = null;
    if (update && update.scheduleRelationship !== NO_DATA && Number.isFinite(update.timestamp)) {
      eta = update.timestamp;
      etaSource = 'live';
      if (planned !== null) { delay = Math.round((eta - planned) / 1000); delaySource = 'live'; }
    } else if (update && update.scheduleRelationship !== NO_DATA && Number.isFinite(update.delay) && planned !== null) {
      delay = update.delay;
      delaySource = 'live';
      eta = planned + delay * 1000;
      etaSource = 'live';
    } else if (planned !== null) {
      if (delay === null && planned < now) {
        // Bez podataka uživo: vozilo još nije stiglo na stanicu čije je planirano vrijeme prošlo
        delay = Math.round((now - planned) / 1000);
        delaySource = 'estimated';
      }
      eta = planned + (delay ?? 0) * 1000;
      etaSource = delaySource ?? 'scheduled';
    }
    // Vozilo koje bi po procjeni već trebalo biti na stanici, a nije, stiže sada
    if (eta !== null && eta < now) eta = now;
    return { ...stop, eta, etaSource };
  });
}

/**
 * Bira dan voznog reda (danas ili jučer, za vožnje iza ponoći) na kojem je referentno planirano vrijeme
 * najbliže sadašnjem trenutku i vraća planirana vremena kao epoch ms.
 * @param {Map<number, number>} secondsBySequence sekunde od početka dana voznog reda (mogu biti > 24 h)
 * @param {number} referenceSeconds
 * @param {((seconds: number) => number)[]} dayResolvers pretvaraju sekunde dana u epoch ms, po jedan za svaki kandidatski dan
 */
export function resolveServiceDay(secondsBySequence, referenceSeconds, dayResolvers, now) {
  let best = null;
  for (const resolve of dayResolvers) {
    const distance = Math.abs(resolve(referenceSeconds) - now);
    if (!best || distance < best.distance) best = { resolve, distance };
  }
  const scheduled = new Map();
  if (!best) return scheduled;
  for (const [sequence, seconds] of secondsBySequence) scheduled.set(sequence, best.resolve(seconds));
  return scheduled;
}
