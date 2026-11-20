import type { Metadata } from "next";
import { RepublishPage } from "@/components/vinted/republish-page";
import { AppShell } from "@/components/shell/app-shell";
import { crumbsFor, pageTitle } from "@/lib/nav";

export const metadata: Metadata = { title: pageTitle("vinted-republier") };

export default function Page() {
  return (
    <AppShell active="vinted-republier" crumbs={crumbsFor("vinted-republier")}>
      <RepublishPage />
    </AppShell>
  );
}
