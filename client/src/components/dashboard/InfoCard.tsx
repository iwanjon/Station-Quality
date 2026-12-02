export const InfoCard = ({
  title,
  headerNote,
  children,
  className = "min-h-[190px]",
}: {
  title: string;
  /** A small, calm note at the right end of the header (same look as the card footers). */
  headerNote?: string;
  children?: React.ReactNode;
  className?: string;
}) => (
  <div
    className={`bg-white rounded-xl shadow p-4 flex flex-col border border-gray-200 ${className}`}
  >
    <div className="mb-3 flex items-baseline justify-between gap-2 border-b border-gray-200 pb-2">
      <h2 className="text-base font-semibold text-gray-800">{title}</h2>
      {headerNote && <span className="text-[11px] text-gray-500">{headerNote}</span>}
    </div>

    <div className="flex-1 min-w-0 w-full flex flex-col">
      {children ?? (
        <p>Konten untuk {title} akan ditampilkan di sini.</p>
      )}
    </div>
  </div>
);
