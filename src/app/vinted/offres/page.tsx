import type { Metadata } from "next";
import { VintedSpace } from "@/components/vinted/vinted-page";
import { AppShell } from "@/components/shell/app-shell";
import { crumbsFor, pageTitle } from "@/lib/nav";

export const metadata: Metadata = { title: pageTitle("vinted-offres") };

export default function Page() {
  return (
    <AppShell active="vinted-offres" crumbs={crumbsFor("vinted-offres")}>
      <VintedSpace tab="offres" />
    </AppShell>
  );
}
