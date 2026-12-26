export default function CategoriesLoading() {
  return (
    <div className="min-h-screen bg-slate-50/70 pb-16">
      <div className="w-full px-3.5 sm:px-6 lg:px-8 xl:px-10 2xl:px-12 py-4 sm:py-6 animate-pulse space-y-5">
        {/* Breadcrumb */}
        <div className="h-4 w-48 bg-slate-200 rounded" />

        {/* Header banner */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 sm:p-6 space-y-2.5">
          <div className="h-7 w-64 bg-slate-200 rounded-lg" />
          <div className="h-4 w-96 max-w-full bg-slate-100 rounded" />
        </div>

        {/* Main layout: Sidebar + Product Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Filters sidebar */}
          <div className="hidden lg:block lg:col-span-3 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 space-y-4">
              <div className="h-5 w-24 bg-slate-200 rounded" />
              <div className="space-y-2.5">
                <div className="h-10 bg-slate-100 rounded-xl" />
                <div className="h-10 bg-slate-100 rounded-xl" />
                <div className="h-10 bg-slate-100 rounded-xl" />
                <div className="h-24 bg-slate-100 rounded-xl" />
              </div>
            </div>
          </div>

          {/* Product grid */}
          <div className="lg:col-span-9 space-y-4">
            <div className="h-12 bg-white rounded-2xl border border-slate-200/80" />
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div
                  key={i}
                  className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden"
                >
                  <div className="aspect-square bg-slate-100" />
                  <div className="p-3 space-y-2">
                    <div className="h-3 w-16 bg-slate-100 rounded" />
                    <div className="h-4 w-full bg-slate-200 rounded" />
                    <div className="h-4 w-2/3 bg-slate-100 rounded" />
                    <div className="h-9 w-full bg-slate-100 rounded-xl mt-2" />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
