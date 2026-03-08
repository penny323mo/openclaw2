import { Badge } from "@/components/shared/badge";
import { Panel } from "@/components/shared/panel";
import { TruthBadges } from "@/components/shared/truth-badges";
import type { TruthMeta } from "@/lib/types/openclaw";

export function MetricCard({
  label,
  value,
  detail,
  tone = "default",
  truth,
}: {
  label: string;
  value: string | number;
  detail: string;
  tone?: "default" | "success" | "warning" | "danger" | "info";
  truth?: TruthMeta;
}) {
  return (
    <Panel className="min-h-36">
      <div className="flex h-full flex-col justify-between gap-4">
        <div className="flex items-center justify-between">
          <p className="text-xs uppercase tracking-[0.22em] text-muted">{label}</p>
          <Badge tone={tone}>{tone === "default" ? "stable" : tone}</Badge>
        </div>
        <div>
          <p className="font-display text-4xl tracking-[0.08em] text-white">{value}</p>
          <p className="mt-2 max-w-xs text-sm text-soft">{detail}</p>
          {truth ? <TruthBadges meta={truth} className="mt-4" /> : null}
        </div>
      </div>
    </Panel>
  );
}
