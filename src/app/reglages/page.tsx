import type { Metadata } from "next";
import { AiSettings } from "@/components/settings/ai-settings";
import { AppShell } from "@/components/shell/app-shell";
import { crumbsFor, pageTitle } from "@/lib/nav";

export const metadata: Metadata = { title: pageTitle("reglages") };

export default function ReglagesPage() {
  return (
    <AppShell active="reglages" crumbs={crumbsFor("reglages")}>
      <AiSettings />
    </AppShell>
  );
}
