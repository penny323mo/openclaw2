import { LazyOfficeConsole } from "@/components/office/lazy-office-console";
import { getOfficeSnapshot } from "@/lib/openclaw/connector";

export default async function OfficePage() {
  const officeSnapshot = await getOfficeSnapshot();
  return <LazyOfficeConsole snapshot={officeSnapshot.data} meta={officeSnapshot.meta} diagnostics={officeSnapshot.diagnostics} />;
}
