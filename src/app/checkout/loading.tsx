export default function CheckoutLoading() {
  return (
    <div className="min-h-[70vh] bg-slate-50/70 py-6 sm:py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-6xl mx-auto animate-pulse space-y-6">
        <div className="h-7 w-56 bg-slate-200 rounded-lg" />
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
              <div className="h-5 w-40 bg-slate-200 rounded" />
              <div className="h-16 bg-slate-100 rounded-xl" />
              <div className="h-16 bg-slate-100 rounded-xl" />
            </div>
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-3">
              <div className="h-5 w-36 bg-slate-200 rounded" />
              <div className="h-12 bg-slate-100 rounded-xl" />
              <div className="h-12 bg-slate-100 rounded-xl" />
            </div>
          </div>
          <div className="lg:col-span-5">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
              <div className="h-5 w-32 bg-slate-200 rounded" />
              <div className="space-y-2.5">
                <div className="h-14 bg-slate-100 rounded-xl" />
                <div className="h-4 w-3/4 bg-slate-100 rounded" />
                <div className="h-4 w-1/2 bg-slate-100 rounded" />
              </div>
              <div className="h-12 bg-blue-100 rounded-xl" />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
