import { STATUS_CONFIG } from "./status";
import { NO_DATA_LABEL } from "../../utilities/qualityLabels";

export const MapLegend = () => {
  const legendItems = [
    { label: "Baik", color: STATUS_CONFIG["Baik"].color },
    { label: "Cukup Baik", color: STATUS_CONFIG["Cukup Baik"].color },
    { label: "Buruk", color: STATUS_CONFIG["Buruk"].color },
    { label: "Mati", color: STATUS_CONFIG["Mati"].color },
    { label: NO_DATA_LABEL, color: STATUS_CONFIG[NO_DATA_LABEL].color },
  ];

  return (
    <div className="absolute bottom-5 left-5 z-[1000] bg-white/70 p-3 rounded-lg shadow-lg">
      <h3 className="font-bold mb-2 text-sm">Keterangan</h3>
      <ul>
        {legendItems.map((item) => (
          <li key={item.label} className="flex items-center mb-1 text-xs">
            <span
              className="w-3 h-3 inline-block mr-2"
              style={{
                width: 0, height: 0,
                borderLeft: '6px solid transparent',
                borderRight: '6px solid transparent',
                borderBottom: `12px solid ${item.color}`,
              }}
            ></span>
            {item.label}
          </li>
        ))}
      </ul>
    </div>
  );
};
