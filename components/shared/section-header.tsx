import type { ReactNode } from "react";

export type SectionHeaderProps = {
  eyebrow: string;
  title?: string;
  description?: string;
  trailing?: ReactNode;
};

export function SectionHeader({ eyebrow, title, description, trailing }: SectionHeaderProps) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <p className="text-xs uppercase tracking-[0.2em] text-muted">{eyebrow}</p>
        {title ? <h2 className="mt-2 font-display text-2xl tracking-[0.06em] text-white">{title}</h2> : null}
        {description ? <p className="mt-3 max-w-3xl text-sm leading-7 text-soft">{description}</p> : null}
      </div>
      {trailing}
    </div>
  );
}
