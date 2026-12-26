export default function AdminLoading() {
  return (
    <div className="space-y-6 animate-pulse min-h-[70vh]">
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <div className="h-7 w-56 bg-slate-200 rounded-lg" />
          <div className="h-4 w-80 max-w-full bg-slate-200/70 rounded" />
        </div>
        <div className="h-9 w-28 bg-slate-200 rounded-xl" />
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="h-24 bg-white rounded-2xl border border-slate-200/80"
          />
        ))}
      </div>

      <div className="h-96 bg-white rounded-2xl border border-slate-200/80" />
    </div>
  );
}
