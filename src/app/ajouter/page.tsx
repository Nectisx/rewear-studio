import type { Metadata } from "next";
import { AddPage } from "@/components/add/add-page";
import { AppShell } from "@/components/shell/app-shell";
import { crumbsFor, pageTitle } from "@/lib/nav";

export const metadata: Metadata = { title: pageTitle("ajouter") };

export default function Page() {
  return (
    <AppShell active="ajouter" crumbs={crumbsFor("ajouter")}>
      <AddPage />
    </AppShell>
  );
}
