import type { Metadata } from "next";
import { ListingSettings } from "@/components/settings/listing-settings";
import { AppShell } from "@/components/shell/app-shell";
import { crumbsFor, pageTitle } from "@/lib/nav";

export const metadata: Metadata = { title: pageTitle("reglages-annonces") };

export default function Page() {
  return (
    <AppShell active="reglages-annonces" crumbs={crumbsFor("reglages-annonces")}>
      <ListingSettings />
    </AppShell>
  );
}
