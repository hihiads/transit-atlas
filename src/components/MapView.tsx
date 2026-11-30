import { t } from '../services/i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Popup, useMap, useMapEvents, CircleMarker, Polyline, ZoomControl } from 'react-leaflet';
import { Vehicle, Stop, TransitShape } from '../types';
import { HeadingTracker } from '../services/vehicleHeading';
import VehicleMarker from './VehicleMarker';
import { vehicleScale } from './vehicleIcon';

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
  useMemo(() => {
    headings.current.setShapes(shapes);
    headings.current.update(vehicles);
  }, [vehicles, shapes]);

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
        <VehicleMarker
          key={vehicle.id}
          vehicle={vehicle}
          scale={scale}
          bearing={headings.current.get(vehicle.id)}
          onClick={onVehicleClick}
        />
      ))}
    </MapContainer>
    </div>
  );
}
