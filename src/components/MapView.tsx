import { relativeUpdateTime, t } from '../services/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents, CircleMarker, Polyline, ZoomControl } from 'react-leaflet';
import L from 'leaflet';
import { Vehicle, Stop, TransitShape } from '../types';
import { HeadingTracker, vehicleImagePose } from '../services/vehicleHeading';

// Ikone vozila: slika ZET-ovog tramvaja/autobusa s brojem linije ispod
const VEHICLE_IMAGES = {
  tram: { src: '/vehicle-icons/zet-tram.png', width: 78, height: 24 },
  bus: { src: '/vehicle-icons/zet-bus.png', width: 62, height: 16 },
} as const;
const LABEL_GAP = 2;

// Što je karta udaljenija, vozila su manja da se ne gomilaju (zoom 15 = osnovna veličina)
function vehicleScale(zoom: number) {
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

const vehicleIconCache = new Map<string, L.DivIcon>();

function vehicleIcon(type: Vehicle['type'], line: string, rare = false, bearing: number | null = null, scale = 1) {
  const image = type === 'tram' || type === 'bus' ? VEHICLE_IMAGES[type] : null;
  // Slika se zrcali i nagiba prema smjeru vožnje; broj linije ostaje uvijek uspravan
  const { flip, rotation } = image ? vehicleImagePose(bearing) : { flip: false, rotation: 0 };
  const key = `${type}|${line}|${rare ? 1 : 0}|${flip ? 'L' : 'R'}${rotation}|${scale}`;
  const cached = vehicleIconCache.get(key);
  if (cached) return cached;

  // Za nepoznat tip vozila ostaje krug s upitnikom, ali broj linije je i dalje vidljiv
  const width = Math.round((image ? image.width : 28) * (image ? scale : Math.max(scale, 0.7)));
  const height = Math.round((image ? image.height : 28) * (image ? scale : Math.max(scale, 0.7)));
  // Pri maloj veličini oznaka linije je sitnija, ali ostaje čitljiva
  const small = scale < 0.7;
  const labelHeight = small ? 14 : 18;
  const rad = (rotation * Math.PI) / 180;
  // Pola visine rotirane slike: oznaka linije ide ispod nje, pa se slike ne preklapaju
  const extent = (Math.abs(Math.sin(rad)) * width + Math.abs(Math.cos(rad)) * height) / 2;
  const boxWidth = Math.max(width, small ? 30 : 44);
  const labelTop = Math.round(height / 2 + extent + LABEL_GAP);
  const transform = `rotate(${rotation}deg)${flip ? ' scaleX(-1)' : ''}`;
  // Veličina je i inline u CSS-u: Tailwind/Leaflet stilovi inače mogu prikazati sliku u punoj veličini
  const body = image
    ? `<img class="vehicle-marker-img" src="${image.src}" alt="" draggable="false" style="width:${width}px;height:${height}px;max-width:none;left:${(boxWidth - width) / 2}px;transform:${transform}" />`
    : `<div class="vehicle-marker-unknown" style="width:${width}px;height:${height}px;left:${(boxWidth - width) / 2}px">?</div>`;
  const labelStyle = `top:${labelTop}px;height:${labelHeight}px;line-height:${labelHeight - 3}px;font-size:${small ? 10 : 12}px;min-width:${small ? 18 : 24}px;padding:0 ${small ? 4 : 6}px`;

  const icon = L.divIcon({
    className: `vehicle-marker${rare ? ' rare-marker' : ''}`,
    html: `${body}<div class="vehicle-marker-line" style="${labelStyle}">${escapeHtml(line)}</div>`,
    iconSize: [boxWidth, labelTop + labelHeight],
    // Sidro je u sredini slike vozila, tako da je točka na karti točno ispod vozila
    iconAnchor: [boxWidth / 2, height / 2],
  });
  vehicleIconCache.set(key, icon);
  return icon;
}

interface MapViewProps {
  vehicles: Vehicle[];
  stops: Stop[];
  shapes: TransitShape[];
  center: [number, number];
  zoom: number;
  showStops: boolean;
  selectedRouteIds?: string[];
  routeStops?: Stop[];
  darkMode?: boolean;
  userLocation?: [number, number];
  onVehicleClick: (vehicle: Vehicle) => void;
  onStopClick: (stop: Stop) => void;
}

function MapController({ center, zoom }: { center: [number, number]; zoom: number }) {
  const map = useMap();

  useEffect(() => {
    map.setView(center, zoom);
  }, [center, zoom, map]);

  return null;
}

function ZoomWatcher({ onZoom }: { onZoom: (zoom: number) => void }) {
  const map = useMapEvents({ zoomend: () => onZoom(map.getZoom()) });
  return null;
}

export default function MapView({
  vehicles,
  stops,
  shapes,
  center,
  zoom,
  showStops,
  selectedRouteIds = [],
  routeStops = [],
  darkMode = false,
  userLocation,
  onVehicleClick,
  onStopClick,
}: MapViewProps) {
  const [mapZoom, setMapZoom] = useState(zoom);
  const scale = vehicleScale(mapZoom);
  const headings = useRef(new HeadingTracker());
  useMemo(() => headings.current.update(vehicles), [vehicles]);

  return (
    <div role="region" aria-label={t("Interaktivna karta javnog prijevoza. Koristite kontrole za zumiranje i pomicanje karte.")} className="h-full w-full">
    <MapContainer
      center={center}
      zoom={zoom}
      className="w-full h-full"
      zoomControl={false}
    >
      <ZoomControl zoomInTitle={t("Povećaj kartu")} zoomOutTitle={t("Smanji kartu")} />
      <MapController center={center} zoom={zoom} />
      <ZoomWatcher onZoom={setMapZoom} />
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />

      {userLocation && <CircleMarker center={userLocation} radius={8} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }}><Popup>{t("Vaša lokacija")}</Popup></CircleMarker>}

      {shapes.filter(shape => selectedRouteIds.includes(shape.routeId) && shape.coordinates.length > 1).map(shape => (
        <Polyline
          key={`selected-${shape.id}`}
          positions={shape.coordinates}
          pathOptions={{ color: darkMode ? '#ffffff' : '#000000', weight: 5, opacity: 0.9 }}
        />
      ))}

      {routeStops.map(stop => (
        <CircleMarker
          key={`route-stop-${stop.id}`}
          center={[stop.lat, stop.lon]}
          radius={6}
          pathOptions={{ color: '#1d4ed8', fillColor: '#ffffff', fillOpacity: 1, weight: 3 }}
          eventHandlers={{
            click: () => onStopClick(stop),
            add: (event) => {
              const path = event.target.getElement() as SVGElement;
              path.setAttribute('tabindex', '0');
              path.setAttribute('role', 'button');
              path.setAttribute('aria-label', t("Otvori stajalište {0}", stop.name));
              path.addEventListener('keydown', (keyEvent) => {
                if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                  keyEvent.preventDefault();
                  onStopClick(stop);
                }
              });
            }
          }}
        />
      ))}

      {/* Stanice */}
      {showStops && stops.map((stop) => (
        <CircleMarker
          key={stop.id}
          center={[stop.lat, stop.lon]}
          radius={5}
          pathOptions={{
            color: '#4b5563',
            fillColor: '#9ca3af',
            fillOpacity: 0.7,
            weight: 2
          }}
          eventHandlers={{
            click: () => onStopClick(stop),
            add: (event) => {
              const path = event.target.getElement() as SVGElement;
              path.setAttribute('tabindex', '0');
              path.setAttribute('role', 'button');
              path.setAttribute('aria-label', t("Otvori stajalište {0}", stop.name));
              path.addEventListener('keydown', (keyEvent) => {
                if (keyEvent.key === 'Enter' || keyEvent.key === ' ') {
                  keyEvent.preventDefault();
                  onStopClick(stop);
                }
              });
            }
          }}
        >
          <Popup>
            <div className="p-2">
              <div className="font-bold text-sm">{stop.name}</div>
              <div className="text-xs text-gray-500">{t("Stanica ZET-a")}</div>
              {stop.code && (
                <div className="text-xs text-gray-500">{t("Kod:") + " "}{stop.code}</div>
              )}
              {stop.wheelchairAccessible && (
                <div className="text-xs text-green-600 mt-1">{t("♿ Pristupačno")}</div>
              )}
            </div>
          </Popup>
        </CircleMarker>
      ))}

      {/* Vozila */}
      {vehicles.map((vehicle) => (
        <Marker
          key={vehicle.id}
          position={[vehicle.lat, vehicle.lon]}
          icon={vehicleIcon(vehicle.type, String(vehicle.line ?? ''), vehicle.rare, headings.current.get(vehicle.id), scale)}
          title={`${vehicle.type === 'tram' ? t("Tramvaj") : vehicle.type === 'bus' ? t("Autobus") : t("Vozilo")} linije ${vehicle.line}, smjer ${vehicle.direction}`}
          alt={`${vehicle.type === 'tram' ? t("Tramvaj") : vehicle.type === 'bus' ? t("Autobus") : t("Vozilo")} linije ${vehicle.line}`}
          eventHandlers={{
            click: () => onVehicleClick(vehicle)
          }}
        >
          <Popup>
            <div className="p-2">
              <div className="font-bold text-lg">{t("Linija") + " "}{vehicle.line}</div>
              <div className="text-xs font-medium text-gray-500">{vehicle.type === 'tram' ? t("Tramvaj") : vehicle.type === 'bus' ? t("Autobus") : t("Tip vozila nije dostupan")}</div>
              <div className="text-sm text-gray-600">{vehicle.direction}</div>
              {vehicle.rare && <div className="font-semibold text-amber-800">{t("Rijetko vozilo")}</div>}
              {vehicle.garageNumber && (
                <div className="text-xs text-gray-500 mt-1">{t("Vozilo:") + " "}{vehicle.garageNumber}
                </div>
              )}
              <div className="text-xs text-gray-600 mt-1">
                {relativeUpdateTime(vehicle.lastUpdate)}
              </div>
            </div>
          </Popup>
        </Marker>
      ))}
    </MapContainer>
    </div>
  );
}
