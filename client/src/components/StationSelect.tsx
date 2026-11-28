const SIZES = {
  narrow: { label: "min-w-[80px]", select: "min-w-[120px]" },
  wide: { label: "min-w-[90px]", select: "min-w-[160px]" },
};

interface StationSelectProps {
  label: string;
  size: keyof typeof SIZES;
  value: string;
  codes: string[];
  onSelect: (code: string) => void;
  /** Show a "Loading..." entry while `codes` is empty. */
  showLoading?: boolean;
}

/** Label plus station code dropdown. The caller supplies the surrounding flex container. */
export const StationSelect = ({ label, size, value, codes, onSelect, showLoading = true }: StationSelectProps) => (
  <>
    <div
      aria-hidden
      className={`${SIZES[size].label} bg-gray-200 text-gray-800 font-bold px-3 py-2 rounded-md text-sm flex items-center justify-center`}
    >
      {label}
    </div>

    <div className="relative">
      <select
        value={value}
        onChange={(e) => onSelect(e.target.value)}
        className={`appearance-none ${SIZES[size].select} border border-gray-300 rounded px-3 pr-10 py-2 text-sm text-gray-700 bg-white focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500`}
      >
        {showLoading && codes.length === 0 && <option value="">Loading...</option>}
        {codes.map((code) => (
          <option key={code} value={code}>
            {code}
          </option>
        ))}
      </select>

      <div className="pointer-events-none absolute right-2 top-1/2 transform -translate-y-1/2 flex items-center">
        <span className="w-px h-6 bg-gray-200 mr-2" />
        <svg className="w-4 h-4 text-gray-400" viewBox="0 0 20 20" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M6 8l4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
    </div>
  </>
);
