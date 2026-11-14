import type { Metadata } from "next";
import { VintedSpace } from "@/components/vinted/vinted-page";
import { AppShell } from "@/components/shell/app-shell";
import { crumbsFor, pageTitle } from "@/lib/nav";

export const metadata: Metadata = { title: pageTitle("vinted-compte") };

export default function Page() {
  return (
    <AppShell active="vinted-compte" crumbs={crumbsFor("vinted-compte")}>
      <VintedSpace tab="compte" />
    </AppShell>
  );
}
