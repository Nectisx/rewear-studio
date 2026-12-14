"use client";

import { RetireDeleteWatcher } from "./vinted/retire-delete";
import { useEffect, type ReactNode } from "react";
import { Toaster } from "sonner";
import { Tooltip } from "radix-ui";
import { initStudio, loadCapabilities } from "@/lib/client/store";
import { resumeRemoteJobs } from "@/lib/client/processing";
import { initPrefs } from "@/lib/client/prefs";
import { useStudio } from "@/lib/client/store";
import { useVintedPolling } from "@/lib/client/vinted";
import { ExtPhotosSync } from "./ext-photos-sync";
import { VintedImportSync } from "./vinted-import";

/** Pages légères du téléphone : elles n'ont pas besoin de charger tout le stock. */
const LIGHT = ["/envoi", "/connexion"];

export function AppProviders({ children }: { children: ReactNode }) {
  useEffect(() => {
    // lu au premier affichage ; depuis ces pages, on rejoint le stock par un rechargement complet
    initPrefs();
    const path = window.location.pathname;
    if (LIGHT.some((p) => path === p || path.startsWith(`${p}/`))) return;
    void Promise.all([initStudio(), loadCapabilities()]).then(() => resumeRemoteJobs());
  }, []);
  return (
    <Tooltip.Provider delayDuration={250}>
      <VintedSync />
      <ExtPhotosSync />
      <VintedImportSync />
      <RetireDeleteWatcher />
      {children}
      <Toaster
        theme="dark"
        position="bottom-center"
        offset={88}
        mobileOffset={88}
        toastOptions={{
          classNames: {
            toast: "!rounded-2xl !border !border-white/10 !bg-ink-750 !text-fg !shadow-2xl",
            description: "!text-fg-muted",
          },
        }}
      />
    </Tooltip.Provider>
  );
}

/** Stock sur le PC : le moteur Vinted est interrogé régulièrement (ventes, messages, étapes à jour). */
function VintedSync() {
  const on = useStudio((s) => s.ready && s.storage?.mode === "pc");
  useVintedPolling(on, 15_000);
  return null;
}
