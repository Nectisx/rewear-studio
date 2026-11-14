import { timingSafeEqual } from "node:crypto";
import { getConfig } from "@/lib/server/config";
import { ACCESS_COOKIE, accessToken, apiError } from "@/lib/server/http";

const attempts = new Map<string, number[]>();

export async function POST(req: Request) {
  const cfg = getConfig();
  if (!cfg.accessCode) return Response.json({ ok: true });

  const ip = req.headers.get("x-rewear-peer") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
  const now = Date.now();
  const recent = (attempts.get(ip) ?? []).filter((t) => now - t < 10 * 60_000);
  if (recent.length >= 10) return apiError("rate_limited", "Trop d'essais. Réessayez dans quelques minutes.", 429);
  recent.push(now);
  attempts.set(ip, recent);

  let code = "";
  try {
    const body = (await req.json()) as { code?: unknown };
    code = typeof body.code === "string" ? body.code.trim() : "";
  } catch {
    return apiError("bad_request", "Requête invalide.", 400);
  }
  const a = Buffer.from(code);
  const b = Buffer.from(cfg.accessCode);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return apiError("access", "Code d'accès incorrect.", 401);

  const res = Response.json({ ok: true });
  const secure = req.url.startsWith("https://") ? "; Secure" : "";
  res.headers.append(
    "Set-Cookie",
    `${ACCESS_COOKIE}=${accessToken(cfg.accessCode, cfg.accessSecret)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${60 * 60 * 24 * 90}${secure}`,
  );
  return res;
}
