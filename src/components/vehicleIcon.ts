import L from 'leaflet';
import { Vehicle } from '../types';
import { vehicleImagePose } from '../services/vehicleHeading';

// Ikone vozila: slika ZET-ovog tramvaja/autobusa s brojem linije ispod
const VEHICLE_IMAGES = {
  tram: { src: '/vehicle-icons/zet-tram.png', width: 78, height: 24 },
  bus: { src: '/vehicle-icons/zet-bus.png', width: 62, height: 16 },
} as const;
const LABEL_GAP = 2;

// Što je karta udaljenija, vozila su manja da se ne gomilaju (zoom 15 = osnovna veličina)
export function vehicleScale(zoom: number) {
  if (zoom <= 11) return 0.4;
  if (zoom === 12) return 0.5;
  if (zoom === 13) return 0.6;
  if (zoom === 14) return 0.8;
  if (zoom === 15) return 1;
  return 1.15;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] as string
  ));
}

function layout(type: Vehicle['type'], scale: number, rotation: number) {
  const image = type === 'tram' || type === 'bus' ? VEHICLE_IMAGES[type] : null;
  // Za nepoznat tip vozila ostaje krug s upitnikom, ali broj linije je i dalje vidljiv
  const factor = image ? scale : Math.max(scale, 0.7);
  const width = Math.round((image ? image.width : 28) * factor);
  const height = Math.round((image ? image.height : 28) * factor);
  // Pri maloj veličini oznaka linije je sitnija, ali ostaje čitljiva
  const small = scale < 0.7;
  const labelHeight = small ? 14 : 18;
  const rad = (rotation * Math.PI) / 180;
  // Pola visine rotirane slike: oznaka linije ide ispod nje, pa se slike ne preklapaju
  const extent = (Math.abs(Math.sin(rad)) * width + Math.abs(Math.cos(rad)) * height) / 2;
  return {
    image, width, height, small, labelHeight,
    boxWidth: Math.max(width, small ? 30 : 44),
    labelTop: Math.round(height / 2 + extent + LABEL_GAP),
    maxExtent: Math.max(width, height) / 2,
  };
}

const iconCache = new Map<string, L.DivIcon>();

/**
 * Ikona ovisi samo o tipu, liniji i veličini. Smjer se primjenjuje naknadno na postojeći element
 * (applyVehiclePose), pa se promjena smjera može animirati umjesto da se ikona zamijeni.
 */
export function vehicleIcon(type: Vehicle['type'], line: string, rare = false, scale = 1) {
  const key = `${type}|${line}|${rare ? 1 : 0}|${scale}`;
  const cached = iconCache.get(key);
  if (cached) return cached;

  const { image, width, height, small, labelHeight, boxWidth, labelTop, maxExtent } = layout(type, scale, 0);
  // Veličina je i inline u CSS-u: Tailwind/Leaflet stilovi inače mogu prikazati sliku u punoj veličini
  const body = image
    ? `<img class="vehicle-marker-img" src="${image.src}" alt="" draggable="false" style="width:${width}px;height:${height}px;max-width:none;left:${(boxWidth - width) / 2}px;transform:rotate(0deg)" />`
    : `<div class="vehicle-marker-unknown" style="width:${width}px;height:${height}px;left:${(boxWidth - width) / 2}px">?</div>`;
  const labelStyle = `top:${labelTop}px;height:${labelHeight}px;line-height:${labelHeight - 3}px;font-size:${small ? 10 : 12}px;min-width:${small ? 18 : 24}px;padding:0 ${small ? 4 : 6}px`;

  const icon = L.divIcon({
    className: `vehicle-marker${rare ? ' rare-marker' : ''}`,
    html: `${body}<div class="vehicle-marker-line" style="${labelStyle}">${escapeHtml(line)}</div>`,
    // Visina je za najgori slučaj (vozilo okrenuto okomito), da oznaka linije uvijek stane u okvir
    iconSize: [boxWidth, Math.ceil(height / 2 + maxExtent + LABEL_GAP + labelHeight)],
    // Sidro je u sredini slike vozila, tako da je točka na karti točno ispod vozila
    iconAnchor: [boxWidth / 2, height / 2],
  });
  iconCache.set(key, icon);
  return icon;
}

/** Okreće sliku vozila prema smjeru vožnje i pomiče oznaku linije ispod nje. */
export function applyVehiclePose(element: HTMLElement, type: Vehicle['type'], scale: number, bearing: number | null) {
  const image = element.querySelector<HTMLElement>('.vehicle-marker-img');
  if (!image) return;
  // Slika se zrcali (zapad) i nagiba; broj linije ostaje uvijek uspravan
  const { flip, rotation } = vehicleImagePose(bearing);
  const { labelTop } = layout(type, scale, rotation);
  image.style.transform = `rotate(${rotation}deg)${flip ? ' scaleX(-1)' : ''}`;
  const label = element.querySelector<HTMLElement>('.vehicle-marker-line');
  if (label) label.style.top = `${labelTop}px`;
}
