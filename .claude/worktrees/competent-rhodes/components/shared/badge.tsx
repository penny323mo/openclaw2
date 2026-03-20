import clsx from "clsx";

export function Badge({
  tone = "default",
  className,
  children,
}: {
  tone?: "default" | "success" | "warning" | "danger" | "info";
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={clsx(
        "inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.18em]",
        {
          "border-white/10 bg-white/5 text-soft": tone === "default",
          "border-emerald-400/20 bg-emerald-400/10 text-ok": tone === "success",
          "border-amber-400/20 bg-amber-400/10 text-warn": tone === "warning",
          "border-rose-400/20 bg-rose-400/10 text-danger": tone === "danger",
          "border-sky-400/20 bg-sky-400/10 text-info": tone === "info",
        },
        className,
      )}
    >
      {children}
    </span>
  );
}
