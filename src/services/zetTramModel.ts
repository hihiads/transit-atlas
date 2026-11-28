export function zetTramModel(zetId: string | null | undefined) {
  if (!/^\d{3,6}$/.test(zetId ?? '')) return null;
  const id = Number(zetId);
  const number = id >= 100000 && id < 110000 ? id - 100000 : id;
  if ((number >= 2201 && number <= 2299) || (number >= 22100 && number <= 22140)) return 'Crotram TMK 2200';
  if (number >= 2401 && number <= 2440) return 'Končar TMK 2400';
  if (number >= 2301 && number <= 2302) return 'Crotram TMK 2300';
  if (number >= 2101 && number <= 2116) return 'TMK 2100';
  if (number >= 1001 && number <= 1011) return 'Adtranz GT6M';
  if (number >= 301 && number <= 350) return 'Tatra KT4YU';
  if (number >= 401 && number <= 494) return 'Tatra T4YU';
  return null;
}
