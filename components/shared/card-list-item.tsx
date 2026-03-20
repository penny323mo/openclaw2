import type { ReactNode } from "react";

export type CardListItemProps = {
  title: string;
  subtitle?: string;
  trailing?: ReactNode;
  children?: ReactNode;
};

export function CardListItem({ title, subtitle, trailing, children }: CardListItemProps) {
  return (
    <article className="rounded-3xl border border-white/8 bg-black/20 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-white">{title}</p>
          {subtitle ? <p className="mt-2 text-sm leading-6 text-soft">{subtitle}</p> : null}
        </div>
        {trailing}
      </div>
      {children}
    </article>
  );
}
