import type { ReactNode } from "react";

export type DetailsDisclosureProps = {
  summary: string;
  children: ReactNode;
  open?: boolean;
};

export function DetailsDisclosure({ summary, children, open }: DetailsDisclosureProps) {
  return (
    <details className="rounded-3xl border border-white/8 bg-black/20 p-4" open={open}>
      <summary className="cursor-pointer list-none text-xs font-semibold uppercase tracking-[0.18em] text-muted">
        {summary}
      </summary>
      <div className="mt-4 space-y-4">
        {children}
      </div>
    </details>
  );
}
