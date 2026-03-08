import { Badge } from "@/components/shared/badge";
import { PageHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { labelTaskStatus } from "@/lib/i18n/labels";
import { getServerTranslator } from "@/lib/i18n/server";
import { getProjectTasks, getProjects } from "@/lib/openclaw/connector";

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getServerTranslator();
  const params = await searchParams;
  const focus = typeof params.focus === "string" ? params.focus : undefined;
  const projects = await getProjects();
  const selected = projects.find((project) => project.id === focus) ?? projects[0] ?? null;
  const tasks = selected ? await getProjectTasks(selected.id) : [];

  return (
    <div className="space-y-6">
      <PageHeader eyebrow={t("page.projects.eyebrow")} title={t("page.projects.title")} description={t("page.projects.description")} />
      <div className="grid gap-4 xl:grid-cols-[1fr_0.9fr]">
        <div className="grid gap-4">
          {projects.map((project) => (
            <a key={project.id} href={`/projects?focus=${project.id}`} className="block">
              <Panel className={selected?.id === project.id ? "border-cyan-400/30" : ""}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-display text-2xl tracking-[0.06em] text-white">{project.name}</h2>
                    <p className="mt-2 text-sm leading-7 text-soft">{project.description}</p>
                  </div>
                  <Badge tone={project.status === "active" ? "success" : "info"}>{project.status}</Badge>
                </div>
                <div className="mt-4 grid gap-4 md:grid-cols-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.owner")}</p>
                    <p className="mt-2 text-sm text-soft">{project.owner_agent}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.priority")}</p>
                    <p className="mt-2 text-sm text-soft">{project.priority}</p>
                  </div>
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-muted">{t("label.progress")}</p>
                    <p className="mt-2 text-sm text-soft">{project.progress}%</p>
                  </div>
                </div>
              </Panel>
            </a>
          ))}
        </div>
        <Panel>
          {selected ? (
            <div className="space-y-4">
              <h2 className="font-display text-2xl tracking-[0.06em] text-white">{selected.name} Tasks</h2>
              {tasks.map((task) => (
                <article key={task.id} className="rounded-2xl border border-white/8 bg-black/20 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm font-medium text-white">{task.title}</p>
                    <Badge tone={task.status === "done" ? "success" : task.status === "failed" ? "danger" : "info"}>
                      {labelTaskStatus(t, task.status)}
                    </Badge>
                  </div>
                  <p className="mt-2 text-sm text-soft">{task.description}</p>
                </article>
              ))}
            </div>
          ) : (
            <p className="text-sm text-soft">{t("detail.selectProject")}</p>
          )}
        </Panel>
      </div>
    </div>
  );
}
