import type { Metadata } from "next";
import { VintedSpace } from "@/components/vinted/vinted-page";
import { AppShell } from "@/components/shell/app-shell";
import { crumbsFor, pageTitle } from "@/lib/nav";

export const metadata: Metadata = { title: pageTitle("vinted-reglages") };

export default function Page() {
  return (
    <AppShell active="vinted-reglages" crumbs={crumbsFor("vinted-reglages")}>
      <VintedSpace tab="reglages" />
    </AppShell>
  );
}
