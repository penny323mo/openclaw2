import type { ReactNode } from "react";

export type StatCardProps = {
  label: string;
  value: ReactNode;
  detail?: string;
  large?: boolean;
};

export function StatCard({ label, value, detail, large = false }: StatCardProps) {
  return (
    <article className="rounded-3xl border border-white/8 bg-black/20 p-4">
      <p className="text-xs uppercase tracking-[0.18em] text-muted">{label}</p>
      <p className={large ? "mt-2 text-2xl font-display text-white" : "mt-2 text-sm text-white"}>{value}</p>
      {detail ? <p className="mt-2 text-sm text-soft">{detail}</p> : null}
    </article>
  );
}
