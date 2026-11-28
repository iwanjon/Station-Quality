import { useMapEvents } from "react-leaflet";

export const MapClickHandler = ({
  onMapClick,
}: {
  onMapClick: () => void;
}) => {
  useMapEvents({
    click: () => {
      onMapClick();
    },
  });

  return null;
};
