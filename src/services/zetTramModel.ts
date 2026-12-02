/**
 * ZET IDs in the live feed: a tram is "10" + its garage number (10482 is tram 482, 102234 is tram 2234),
 * except TMK 2200 trams 22100–22140, which come without the prefix. Buses have 1–4 digit IDs (482 is bus 482).
 */
export function zetTramNumber(zetId: string | null | undefined) {
  if (/^10\d{3,4}$/.test(zetId ?? '')) return Number(zetId!.slice(2));
  if (/^221\d\d$/.test(zetId ?? '') && Number(zetId) <= 22140) return Number(zetId);
  return null;
}

/** The model of a tram from its garage number (482, 2234), not its ZET ID. */
export function tramModelByNumber(garageNumber: string | number | null | undefined) {
  if (!/^\d{3,5}$/.test(String(garageNumber ?? ''))) return null;
  const number = Number(garageNumber);
  if ((number >= 2201 && number <= 2299) || (number >= 22100 && number <= 22140)) return 'Crotram TMK 2200';
  if (number >= 2401 && number <= 2440) return 'Končar TMK 2400';
  if (number >= 2301 && number <= 2302) return 'Crotram TMK 2300';
  if (number >= 2101 && number <= 2116) return 'TMK 2100';
  if (number >= 1001 && number <= 1011) return 'Adtranz GT6M';
  if (number >= 301 && number <= 350) return 'Tatra KT4YU';
  if (number >= 401 && number <= 494) return 'Tatra T4YU';
  return null;
}

/** The model of a tram from its ZET ID; null for bus IDs. */
export function zetTramModel(zetId: string | null | undefined) {
  return tramModelByNumber(zetTramNumber(zetId));
}

/** A live tram's model: from its ZET ID, or from its garage number when the feed sent no ID. */
export function vehicleTramModel(vehicle: { zetId?: string | null; garageNumber?: string | null }) {
  return vehicle.zetId ? zetTramModel(vehicle.zetId) : tramModelByNumber(vehicle.garageNumber);
}
