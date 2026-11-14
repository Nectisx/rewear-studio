import { Dashboard } from "@/components/dashboard/dashboard";
import { AppShell } from "@/components/shell/app-shell";
import { crumbsFor } from "@/lib/nav";

export default function Home() {
  return (
    <AppShell active="dashboard" crumbs={crumbsFor("dashboard")}>
      <Dashboard />
    </AppShell>
  );
}
