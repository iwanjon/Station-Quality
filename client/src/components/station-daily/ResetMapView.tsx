import { useEffect } from 'react';
import { useMap } from "react-leaflet";

export function ResetMapView({ center, zoom }: { center: [number, number], zoom: number }) {
  const map = useMap();
  useEffect(() => { map.setView(center, zoom); }, [map, center, zoom]);
  return null;
}
