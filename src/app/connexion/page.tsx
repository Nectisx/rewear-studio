import { Suspense } from "react";
import type { Metadata } from "next";
import { NotLinked } from "@/components/phone/not-linked";

export const metadata: Metadata = { title: "Relier cet appareil · REWEAR STUDIO" };

export default function ConnexionPage() {
  return (
    <Suspense>
      <NotLinked />
    </Suspense>
  );
}
