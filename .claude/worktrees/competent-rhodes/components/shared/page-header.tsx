export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
}: {
  eyebrow: string;
  title: string;
  description: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
      <div className="space-y-3">
        <p className="text-xs uppercase tracking-[0.24em] text-muted">{eyebrow}</p>
        <h1 className="font-display text-3xl tracking-[0.06em] text-white lg:text-4xl">{title}</h1>
        <p className="max-w-3xl text-sm leading-7 text-soft">{description}</p>
      </div>
      {actions ? <div className="flex flex-wrap gap-3">{actions}</div> : null}
    </div>
  );
}
