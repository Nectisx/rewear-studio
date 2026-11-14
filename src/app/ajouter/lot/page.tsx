import type { Metadata } from "next";
import { BulkImport } from "@/components/bulk/bulk-import";
import { AppShell } from "@/components/shell/app-shell";

export const metadata: Metadata = { title: "Import en masse · REWEAR STUDIO" };

export default function Page() {
  return (
    <AppShell active="ajouter" crumbs={[{ label: "Préparer" }, { label: "Ajouter des articles", href: "/ajouter" }, { label: "Import en masse" }]}>
      <BulkImport />
    </AppShell>
  );
}
