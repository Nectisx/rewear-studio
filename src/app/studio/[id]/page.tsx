import { Suspense } from "react";
import { Studio } from "@/components/studio/studio";
import { AppShell } from "@/components/shell/app-shell";

export default function StudioPage({ params }: PageProps<"/studio/[id]">) {
  return (
    <AppShell active="studio" crumbs={[{ label: "Stock", href: "/stock" }, { label: "Article" }]} fill aiBanner>
      <Suspense fallback={<div className="min-h-[60dvh]" aria-busy="true" />}>
        {params.then(({ id }) => (
          <Studio id={id} />
        ))}
      </Suspense>
    </AppShell>
  );
}
