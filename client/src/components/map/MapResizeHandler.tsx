import { useEffect } from "react";
import { useMap } from "react-leaflet";

/** Redraws the map after its container changes size, which happens when `trigger` flips. */
export const MapResizeHandler = ({ trigger }: { trigger: boolean }) => {
  const map = useMap();

  useEffect(() => {
    const frameId = window.requestAnimationFrame(() => {
      map.invalidateSize();
    });

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [trigger, map]);

  return null;
};
