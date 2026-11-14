import { NextResponse, type NextRequest } from "next/server";

/**
 * Pages de l'app ouvertes depuis un autre appareil du réseau : sans appairage, direction la page
 * qui explique comment relier l'appareil au PC. Simple aiguillage d'affichage : chaque route d'API
 * vérifie elle-même l'appareil (les API sont exclues ici, la Proxy tronquerait les gros envois).
 */
const LOCAL = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);

export function proxy(req: NextRequest) {
  const peer = req.headers.get("x-rewear-peer");
  if (peer === null || LOCAL.has(peer)) return NextResponse.next();
  if (process.env.REWEAR_STORAGE?.trim().toLowerCase() === "navigateur") return NextResponse.next();
  if (req.cookies.get("rw_device")?.value) return NextResponse.next();
  if (req.nextUrl.pathname === "/connexion") return NextResponse.next();
  const url = req.nextUrl.clone();
  url.pathname = "/connexion";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!api/|_next/|favicon\\.ico|demo/|backgrounds/|.*\\.(?:png|jpg|jpeg|webp|svg|ico|onnx|txt)$).*)"],
};
