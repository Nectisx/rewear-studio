import type { Metadata } from "next";
import { StockPage } from "@/components/stock/stock-page";
import { AppShell } from "@/components/shell/app-shell";
import { crumbsFor, pageTitle } from "@/lib/nav";

export const metadata: Metadata = { title: pageTitle("stock") };

export default function Page() {
  return (
    <AppShell active="stock" crumbs={crumbsFor("stock")}>
      <StockPage />
    </AppShell>
  );
}
