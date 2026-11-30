import { useCallback, useState } from 'react';

// Izgled vozila na karti. Novi stil dodaje se ovdje (popis), u index.css (.vi-<stil>) i u vehicleIcon.ts po potrebi.
export type VehicleIconStyle = 'basic' | 'circles';

export const VEHICLE_ICON_STYLES: VehicleIconStyle[] = ['basic', 'circles'];
export const DEFAULT_VEHICLE_ICON_STYLE: VehicleIconStyle = 'basic';

const STORAGE_KEY = 'transit-vehicle-icon-style';

export function readVehicleIconStyle(): VehicleIconStyle {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return VEHICLE_ICON_STYLES.includes(value as VehicleIconStyle) ? value as VehicleIconStyle : DEFAULT_VEHICLE_ICON_STYLE;
  } catch {
    return DEFAULT_VEHICLE_ICON_STYLE;
  }
}

export function useVehicleIconStyle() {
  const [style, setStyleState] = useState<VehicleIconStyle>(readVehicleIconStyle);
  const setStyle = useCallback((next: VehicleIconStyle) => {
    setStyleState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Privatni način rada: izbor vrijedi samo do zatvaranja stranice
    }
  }, []);
  return [style, setStyle] as const;
}
