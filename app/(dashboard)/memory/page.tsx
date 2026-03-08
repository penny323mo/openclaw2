import { Badge } from "@/components/shared/badge";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { getServerTranslator } from "@/lib/i18n/server";
import { getMemoryFiles, readMemoryFile } from "@/lib/openclaw/connector";

function valueFromSearchParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

export default async function MemoryPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getServerTranslator();
  const params = await searchParams;
  const selected = valueFromSearchParam(params.selected);
  const files = await getMemoryFiles();
  const filtered = files;
  const preview = selected ? await readMemoryFile(selected).catch(() => null) : files[0] ? await readMemoryFile(files[0].path) : null;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t("page.memory.eyebrow")} title={t("page.memory.title")} description={t("page.memory.description")} />
      <div className="grid gap-4 xl:grid-cols-[0.9fr_1.3fr]">
        <Panel>
          <div className="space-y-5">
            {["daily-journal", "long-term"].map((group) => (
              <div key={group} className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs uppercase tracking-[0.2em] text-muted">{group.replaceAll("-", " ")}</p>
                  <Badge tone="info">{filtered.filter((file) => file.kind === group).length}</Badge>
                </div>
                {filtered.filter((file) => file.kind === group).map((file) => (
                  <a key={file.id} href={`/memory?selected=${encodeURIComponent(file.path)}`} className="block rounded-2xl border border-white/8 bg-black/20 p-4">
                    <p className="text-sm font-medium text-white">{file.title}</p>
                    <p className="mt-1 text-xs uppercase tracking-[0.16em] text-muted">{file.path}</p>
                    <p className="mt-2 text-sm text-soft">
                      {file.word_count} words · {Math.ceil(file.size / 1024)} KB
                    </p>
                  </a>
                ))}
              </div>
            ))}
          </div>
        </Panel>

        <Panel>
          {preview ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-display text-2xl tracking-[0.06em] text-white">{preview.title}</h2>
                <Badge tone="info">{String(preview.meta.kind ?? "memory")}</Badge>
              </div>
              <div className="flex flex-wrap gap-4 text-xs uppercase tracking-[0.16em] text-muted">
                <span>{String(preview.meta.modified)}</span>
                <span>{String(preview.meta.size)} bytes</span>
                <span>{String(preview.meta.words)} words</span>
              </div>
              <div className="markdown" dangerouslySetInnerHTML={{ __html: preview.html }} />
            </div>
          ) : (
            <p className="text-sm text-soft">{t("common.selectToPreview")}</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
