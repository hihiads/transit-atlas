// ZET-ov trip_id nosi broj voznog reda: 0_20_27701_284_10163 je vozni red 277/1 na liniji 284.
// Zadnje dvije znamenke su redni broj, ostatak je osnovna linija (vozni red može voziti i drugu liniju).
export function zetRunNumber(tripId: string | null | undefined) {
  const block = /^\d+_\d+_(\d{3,})_[^_]+_\d+$/.exec(tripId ?? '')?.[1];
  return block ? `${block.slice(0, -2)}/${Number(block.slice(-2))}` : null;
}
