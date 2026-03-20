function LoadingBlock({ className }: { className?: string }) {
  return <div className={`animate-pulse rounded-3xl border border-white/8 bg-white/[0.04] ${className ?? ""}`} />;
}

export default function DashboardLoading() {
  return (
    <div className="space-y-6">
      <LoadingBlock className="h-28" />
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <LoadingBlock className="h-32" />
        <LoadingBlock className="h-32" />
        <LoadingBlock className="h-32" />
        <LoadingBlock className="h-32" />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1.2fr_0.8fr]">
        <LoadingBlock className="h-[24rem]" />
        <LoadingBlock className="h-[24rem]" />
      </div>
    </div>
  );
}
