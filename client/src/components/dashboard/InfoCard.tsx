export const InfoCard = ({
  title,
  children,
  className = "min-h-[190px]",
}: {
  title: string;
  children?: React.ReactNode;
  className?: string;
}) => (
  <div
    className={`bg-white rounded-xl shadow p-4 flex flex-col border border-gray-200 ${className}`}
  >
    <h2 className="text-base font-semibold text-gray-800 border-b border-gray-200 pb-2 mb-3">
      {title}
    </h2>

    <div className="flex-1 min-w-0 w-full flex flex-col">
      {children ?? (
        <p>Konten untuk {title} akan ditampilkan di sini.</p>
      )}
    </div>
  </div>
);
