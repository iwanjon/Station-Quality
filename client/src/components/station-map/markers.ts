import L from "leaflet";
import { type Stasiun } from "../../types/station";
import { triangleIcon } from "../../utilities/mapIcons";

// Function to get color based on station status
export const getColorByStatus = (): string => {
  return '#6b7280'; // gray for all stations
};

export const getMarkerIcon = (station: Stasiun, selectedStation: Stasiun | null) => {
  if (selectedStation?.stasiun_id === station.stasiun_id) {
    return L.divIcon({
      className: "",
      html: `
        <div style="
          width: 0;
          height: 0;
          border-left: 8px solid transparent;
          border-right: 8px solid transparent;
          border-bottom: 16px solid #2563eb;
          position: relative;
        ">
          <div style="
            position: absolute;
            left: -9px;
            top: -2px;
            width: 0;
            height: 0;
            border-left: 9px solid transparent;
            border-right: 9px solid transparent;
            border-bottom: 18px solid #111827;
            z-index: -1;
          "></div>
        </div>
      `,
      iconSize: [18, 18],
      iconAnchor: [9, 18],
    });
  }

  return triangleIcon(getColorByStatus());
};
