import { StoreHydrator } from "@/components/dashboard/store-hydrator";
import { WorkflowPipeline } from "@/components/views/workflow-pipeline";
import { getServerTranslator } from "@/lib/i18n/server";
import { getAgentsSnapshot, getAuditLogs, getProjects, getTaskExecutions, getTasksSnapshot } from "@/lib/openclaw/connector";

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const t = await getServerTranslator();
  const params = await searchParams;
  const focus = typeof params.focus === "string" ? params.focus : undefined;
  const [tasksSnapshot, agentsSnapshot, projects] = await Promise.all([getTasksSnapshot(), getAgentsSnapshot(), getProjects()]);
  const tasks = tasksSnapshot.data;
  const agents = agentsSnapshot.data;
  const focusedTask = tasks.find((task) => task.id === focus) ?? tasks[0] ?? null;
  const [audit, executions] = focusedTask
    ? await Promise.all([
        getAuditLogs({ targetType: "task", targetId: focusedTask.id }),
        getTaskExecutions(focusedTask.id),
      ])
    : [[], []];

  return (
    <>
      <StoreHydrator data={{ tasks, agents }} />
      <WorkflowPipeline
        t={t}
        tasksSnapshot={tasksSnapshot}
        agents={agents}
        projects={projects}
        focusedTask={focusedTask}
        audit={audit}
        executions={executions}
      />
    </>
  );
}
