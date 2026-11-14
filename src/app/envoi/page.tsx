import type { Metadata } from "next";
import { SendPhotos } from "@/components/phone/send-photos";

export const metadata: Metadata = { title: "Envoyer des photos au PC · REWEAR STUDIO" };

export default function EnvoiPage() {
  return <SendPhotos />;
}
