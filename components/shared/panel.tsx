import clsx from "clsx";

export function Panel({
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLElement>) {
  return (
    <section {...props} className={clsx("panel p-5", className)}>
      {children}
    </section>
  );
}
