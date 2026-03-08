import clsx from "clsx";

export function Panel({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  return <section className={clsx("panel panel-grid p-5", className)}>{children}</section>;
}
