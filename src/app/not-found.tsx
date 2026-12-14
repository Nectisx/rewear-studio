import Link from "next/link";
import { AppShell } from "@/components/shell/app-shell";

export const metadata = { title: "Page introuvable · REWEAR STUDIO" };

export default function NotFound() {
  return (
    <AppShell active="dashboard" crumbs={["Page introuvable"]}>
      <div className="mx-auto grid max-w-lg gap-4 px-4 py-20 text-center">
        <p className="text-5xl font-semibold tabular-nums text-fg-subtle">404</p>
        <h1 className="text-xl font-semibold">Cette page n&apos;existe pas</h1>
        <p className="text-sm text-fg-muted">L&apos;adresse est peut-être incomplète, ou l&apos;article a été supprimé.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <Link href="/" className="focus-ring inline-flex h-10 items-center rounded-lg bg-primary px-4 text-sm font-medium text-primary-fg">
            Retour à l&apos;accueil
          </Link>
          <Link href="/vinted" className="focus-ring inline-flex h-10 items-center rounded-lg border border-white/10 px-4 text-sm text-fg-muted hover:text-fg">
            Espace Vinted
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
