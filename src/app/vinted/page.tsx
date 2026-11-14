import type { Metadata } from "next";
import { VintedSpace } from "@/components/vinted/vinted-page";
import { AppShell } from "@/components/shell/app-shell";
import { crumbsFor, pageTitle } from "@/lib/nav";

export const metadata: Metadata = { title: pageTitle("vinted-accueil") };

export default function Page() {
  return (
    <AppShell active="vinted-accueil" crumbs={crumbsFor("vinted-accueil")}>
      <VintedSpace tab="accueil" />
    </AppShell>
  );
}
