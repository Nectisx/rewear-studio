import { connection } from "next/server";
import { renderSVG } from "uqr";
import { lanAddresses, newPairCode, storeGuard } from "@/lib/server/store/access";

/** Crée un code d'appairage à usage unique (10 min) et son QR code. Uniquement depuis le PC. */
export async function POST(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  const host = req.headers.get("host") ?? "localhost:3000";
  const port = host.includes(":") ? host.split(":").pop() : "80";
  const { code, expiresAt } = newPairCode();
  const urls = lanAddresses().map((ip) => `http://${ip}${port === "80" ? "" : `:${port}`}/api/pair/claim?c=${encodeURIComponent(code)}`);
  const qr = urls[0] ? renderSVG(urls[0], { ecc: "M", border: 2, pixelSize: 8, whiteColor: "#ffffff", blackColor: "#0b0b0c" }) : null;
  return Response.json({ expiresAt, urls, qr }, { headers: { "Cache-Control": "no-store" } });
}
