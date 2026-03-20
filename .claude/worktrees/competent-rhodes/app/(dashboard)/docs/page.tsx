import { Badge } from "@/components/shared/badge";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { getServerTranslator } from "@/lib/i18n/server";
import { getDocs, readDoc } from "@/lib/openclaw/connector";

function valueFromSearchParam(value: string | string[] | undefined) {
  return typeof value === "string" ? value : "";
}

export default async function DocsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getServerTranslator();
  const params = await searchParams;
  const selected = valueFromSearchParam(params.selected);
  const query = valueFromSearchParam(params.query).toLowerCase();
  const fileType = valueFromSearchParam(params.fileType).toLowerCase();
  const tag = valueFromSearchParam(params.tag).toLowerCase();
  const docs = await getDocs();
  const filtered = docs.filter((doc) => {
    const queryMatch = !query || `${doc.title} ${doc.path} ${doc.tags}`.toLowerCase().includes(query);
    const fileTypeMatch = !fileType || doc.file_type.toLowerCase() === fileType;
    const tagMatch = !tag || doc.tags.toLowerCase().includes(tag);
    return queryMatch && fileTypeMatch && tagMatch;
  });
  const preview = selected
    ? await readDoc(selected).catch(() => null)
    : filtered[0]
      ? await readDoc(filtered[0].path)
      : null;

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t("page.docs.eyebrow")} title={t("page.docs.title")} description={t("page.docs.description")} />

      <Panel>
        <form className="grid gap-3 md:grid-cols-3">
          <input name="query" defaultValue={query} placeholder={t("topbar.searchPlaceholder")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
          <input name="fileType" defaultValue={fileType} placeholder={t("label.type")} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
          <input name="tag" defaultValue={tag} placeholder="Tag" className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none placeholder:text-muted" />
          <div className="md:col-span-3">
            <button type="submit" className="rounded-full border border-cyan-400/30 bg-cyan-400/12 px-4 py-2 text-xs font-semibold uppercase tracking-[0.18em] text-white">
              {t("actions.applyFilters")}
            </button>
          </div>
        </form>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-[0.9fr_1.3fr]">
        <Panel>
          <div className="space-y-3">
            {filtered.map((doc) => (
              <a key={doc.id} href={`/docs?selected=${encodeURIComponent(doc.path)}&query=${encodeURIComponent(query)}&fileType=${encodeURIComponent(fileType)}&tag=${encodeURIComponent(tag)}`} className="block rounded-2xl border border-white/8 bg-black/20 p-4">
                <div className="flex items-center justify-between gap-3">
                  <p className="text-sm font-medium text-white">{doc.title}</p>
                  <Badge tone="info">{doc.file_type}</Badge>
                </div>
                <p className="mt-2 text-xs uppercase tracking-[0.16em] text-muted">{doc.tags || t("common.noTags")}</p>
                <p className="mt-2 text-sm text-soft">{doc.word_count} words · {Math.ceil(doc.size / 1024)} KB</p>
              </a>
            ))}
          </div>
        </Panel>

        <Panel>
          {preview ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3">
                <h2 className="font-display text-2xl tracking-[0.06em] text-white">{preview.title}</h2>
                <Badge tone="info">{String(preview.meta.fileType ?? "doc")}</Badge>
              </div>
              <div className="flex flex-wrap gap-4 text-xs uppercase tracking-[0.16em] text-muted">
                <span>{String(preview.meta.tags || t("common.noTags"))}</span>
                <span>{String(preview.meta.modified)}</span>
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
