import type { Metadata } from "next";
import { ComptaPage } from "@/components/compta/compta-page";
import { AppShell } from "@/components/shell/app-shell";
import { crumbsFor, pageTitle } from "@/lib/nav";

export const metadata: Metadata = { title: pageTitle("comptabilite") };

export default function Page() {
  return (
    <AppShell active="comptabilite" crumbs={crumbsFor("comptabilite")}>
      <ComptaPage />
    </AppShell>
  );
}
