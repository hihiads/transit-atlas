// Trase u GTFS-u imaju točku svakih nekoliko metara (79 tisuća točaka za cijeli Zagreb, 1,7 MB JSON-a).
// Za crtanje na karti i određivanje smjera vozila dovoljno je puno manje točaka, pa se trasa pojednostavljuje
// (Douglas-Peucker) tako da nijedna izvorna točka nije dalje od `toleranceMeters` od pojednostavljene linije.

const METERS_PER_DEGREE = 111320;

export function simplifyShape(points, { toleranceMeters = 4, decimals = 5 } = {}) {
  const factor = 10 ** decimals;
  const rounded = [];
  for (const [lat, lon] of points) {
    const point = [Math.round(lat * factor) / factor, Math.round(lon * factor) / factor];
    const last = rounded[rounded.length - 1];
    if (!last || last[0] !== point[0] || last[1] !== point[1]) rounded.push(point);
  }
  if (rounded.length < 3) return rounded;

  const k = Math.cos((rounded[0][0] * Math.PI) / 180);
  const x = point => point[1] * k * METERS_PER_DEGREE;
  const y = point => point[0] * METERS_PER_DEGREE;
  const keep = new Uint8Array(rounded.length);
  keep[0] = keep[rounded.length - 1] = 1;
  const stack = [[0, rounded.length - 1]];
  while (stack.length) {
    const [start, end] = stack.pop();
    const ax = x(rounded[start]), ay = y(rounded[start]);
    const dx = x(rounded[end]) - ax, dy = y(rounded[end]) - ay;
    const length = Math.hypot(dx, dy);
    let farthest = 0, index = -1;
    for (let i = start + 1; i < end; i++) {
      const px = x(rounded[i]) - ax, py = y(rounded[i]) - ay;
      // Udaljenost do pravca; ako su krajevi isti (petlja), do same točke
      const distance = length < 1e-6 ? Math.hypot(px, py) : Math.abs(dy * px - dx * py) / length;
      if (distance > farthest) { farthest = distance; index = i; }
    }
    if (index !== -1 && farthest > toleranceMeters) {
      keep[index] = 1;
      stack.push([start, index], [index, end]);
    }
  }
  return rounded.filter((_, i) => keep[i]);
}
