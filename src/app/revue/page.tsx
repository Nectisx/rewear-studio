import type { Metadata } from "next";
import { QuickReview } from "@/components/review/quick-review";
import { AppShell } from "@/components/shell/app-shell";
import { crumbsFor, pageTitle } from "@/lib/nav";

export const metadata: Metadata = { title: pageTitle("revue") };

export default function RevuePage() {
  return (
    <AppShell active="revue" crumbs={crumbsFor("revue")} aiBanner>
      <QuickReview />
    </AppShell>
  );
}
