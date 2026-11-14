import { connection } from "next/server";
import { storeGuard } from "@/lib/server/store/access";
import { clock, getSettings, journal, saveSettings } from "@/lib/server/vinted/db";
import { snapshot } from "@/lib/server/vinted/engine";
import { setOntology, syncOfficial, tokenFor } from "@/lib/server/vinted/official";
import { fetchOntology, splitToken, VpiError, type VpiEnv } from "@/lib/server/vinted/vpi";
import { writeSecrets } from "@/lib/server/secrets";
import type { ConnectorKind, VintedSettings } from "@/lib/vinted/types";

const bad = (message: string, status = 400) => Response.json({ error: { code: "bad_request", message, retryable: false } }, { status });
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const envOf = (v: unknown): VpiEnv => (v === "production" ? "production" : "sandbox");

function publicUrl(v: unknown): string | null {
  const t = text(v, 300).replace(/\/+$/, "");
  if (!t) return "";
  try {
    const u = new URL(t);
    return u.protocol === "https:" && !u.search && !u.hash ? u.origin + u.pathname.replace(/\/+$/, "") : null;
  } catch {
    return null;
  }
}

const LABELS: Record<ConnectorKind, string> = {
  simulateur: "compte de démonstration",
  assiste: "compte Vinted en mode assisté",
  officiel: "compte Vinted Pro (API officielle)",
};

/**
 * Relier ou délier le compte Vinted (depuis le PC uniquement) :
 * - link_demo : compte de démonstration (simulateur, acheteurs fictifs) ;
 * - link_assisted : vrai compte, sans automatisation (vous agissez sur vinted.fr) ;
 * - link_official : API Vinted Pro Integrations (jeton du portail Vinted Pro, testé avant d'être retenu) ;
 * - update : nom, adresse publique des photos, brouillons ; refresh_ontology ; sync ; unlink.
 */
export async function POST(req: Request) {
  await connection();
  const { blocked } = storeGuard(req, { localOnly: true });
  if (blocked) return blocked;
  let b: Record<string, unknown>;
  try {
    b = (await req.json()) as Record<string, unknown>;
  } catch {
    return bad("Requête illisible.");
  }
  const now = clock();
  const cur = getSettings();
  const save = (next: VintedSettings, what: string) => {
    saveSettings(next);
    journal(now, "vous", "Compte Vinted", null, what);
  };
  const name = text(b.name, 60);

  switch (b.action) {
    case "link_demo":
      save({ ...cur, connector: "simulateur", account: { ...cur.account, linked: true, name: name || "Boutique de démonstration", linkedAt: now } }, "Relié au compte de démonstration.");
      break;
    case "link_assisted":
      save({ ...cur, connector: "assiste", account: { ...cur.account, linked: true, name: name && name !== "Boutique de démonstration" ? name : "Mon compte Vinted", linkedAt: now } }, "Relié en mode assisté (aucune action automatique sur vinted.fr).");
      break;
    case "link_official": {
      const env = envOf(b.environment);
      const given = text(b.token, 600);
      const token = given || tokenFor(env);
      if (!token) return bad("Collez le jeton généré sur le portail Vinted Pro Integrations.");
      try {
        splitToken(token);
      } catch (e) {
        return bad(e instanceof Error ? e.message : "Jeton illisible.");
      }
      const url = publicUrl(b.publicUrl);
      if (url === null) return bad("Adresse publique invalide : une adresse https, sans paramètre (ex. https://photos.ma-boutique.fr).");
      try {
        const ontology = await fetchOntology(env, token, Date.now());
        if (!ontology.leaves.length) return bad("Vinted a répondu, mais sans catégorie : réessayez plus tard.");
        setOntology(ontology);
      } catch (e) {
        return bad(e instanceof VpiError ? e.message : "Connexion à Vinted impossible.", 502);
      }
      if (given) writeSecrets((s) => ({ ...s, vpi: { ...s.vpi, [env]: given } }));
      save(
        {
          ...cur,
          connector: "officiel",
          account: { ...cur.account, linked: true, environment: env, name: name || cur.account.name || "Ma boutique Vinted Pro", publicUrl: url || cur.account.publicUrl, linkedAt: now },
        },
        `Relié à Vinted Pro Integrations (${env === "sandbox" ? "environnement de test" : "production"}).`,
      );
      break;
    }
    case "update": {
      const url = "publicUrl" in b ? publicUrl(b.publicUrl) : cur.account.publicUrl;
      if (url === null) return bad("Adresse publique invalide : une adresse https, sans paramètre.");
      save(
        { ...cur, account: { ...cur.account, name: name || cur.account.name, publicUrl: url, asDraft: "asDraft" in b ? !!b.asDraft : cur.account.asDraft } },
        "Compte mis à jour.",
      );
      break;
    }
    case "refresh_ontology": {
      if (cur.connector !== "officiel") return bad("Réservé à l'API officielle.");
      const token = tokenFor(cur.account.environment);
      if (!token) return bad("Aucun jeton enregistré.");
      try {
        setOntology(await fetchOntology(cur.account.environment, token, Date.now()));
      } catch (e) {
        return bad(e instanceof VpiError ? e.message : "Connexion à Vinted impossible.", 502);
      }
      journal(now, "vous", "Référentiel Vinted mis à jour", null, "Catégories, tailles, états et formats de colis rechargés.");
      break;
    }
    case "sync":
      if (cur.connector !== "officiel") return bad("Réservé à l'API officielle.");
      await syncOfficial(now, true);
      break;
    case "unlink": {
      const forget = !!b.forgetToken;
      if (forget) writeSecrets((s) => ({ ...s, vpi: {} }));
      save({ ...cur, account: { ...cur.account, linked: false } }, `Compte délié (${LABELS[cur.connector]})${forget ? ", jetons effacés" : ""}. Les annonces et l'historique sont conservés.`);
      break;
    }
    default:
      return bad("Action inconnue.");
  }
  return Response.json(snapshot());
}
