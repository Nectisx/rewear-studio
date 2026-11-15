import "server-only";
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { closeStore, dataDir, meta, setMeta, storageEnabled, store } from "./store/db";

/**
 * Sauvegarde du stock sur le PC.
 * - La base (articles, ventes, réglages) est copiée chaque jour dans `base/AAAA-MM-JJ_HHhMM.sqlite`
 *   (instantané cohérent par « VACUUM INTO »), en gardant les 7 derniers.
 * - Les photos sont copiées dans `fichiers/` au fur et à mesure (seules les nouvelles), une seule fois.
 * - Les clés (data/cles.json) ne sont jamais copiées.
 * Restaurer remet une base et les photos manquantes, après une sauvegarde de sécurité de l'état actuel.
 */

const KEEP = 7;
const DAY = 24 * 3600_000;

export interface BackupInfo {
  id: string;
  at: number;
  bytes: number;
}

export interface BackupState {
  dir: string;
  /** Dossier choisi dans l'app (sinon REWEAR_BACKUP_DIR, sinon data/sauvegardes). */
  source: "app" | "env" | "defaut";
  /** Même disque que les données : protège d'une erreur, pas d'une panne du disque. */
  sameDisk: boolean | null;
  last: number | null;
  lastError: string | null;
  list: BackupInfo[];
}

function chosenDir(): { dir: string; source: BackupState["source"] } {
  const fromApp = meta("backup_dir");
  if (fromApp) return { dir: fromApp, source: "app" };
  const fromEnv = process.env.REWEAR_BACKUP_DIR?.trim();
  if (fromEnv) return { dir: path.resolve(fromEnv), source: "env" };
  return { dir: path.join(/* turbopackIgnore: true */ dataDir(), "sauvegardes"), source: "defaut" };
}

const stamp = (t: number) => {
  const d = new Date(t);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}h${p(d.getMinutes())}`;
};

function list(dir: string): BackupInfo[] {
  const base = path.join(/* turbopackIgnore: true */ dir, "base");
  if (!existsSync(base)) return [];
  return readdirSync(base)
    .filter((f) => /^\d{4}-\d{2}-\d{2}_\d{2}h\d{2}(-\d+)?\.sqlite$/.test(f))
    .map((f) => {
      const st = statSync(path.join(/* turbopackIgnore: true */ base, f));
      return { id: f.replace(/\.sqlite$/, ""), at: st.mtimeMs, bytes: st.size };
    })
    .sort((a, b) => b.at - a.at);
}

function sameDisk(dir: string): boolean | null {
  try {
    let probe = dir;
    while (!existsSync(probe) && path.dirname(probe) !== probe) probe = path.dirname(probe);
    return statSync(probe).dev === statSync(dataDir()).dev;
  } catch {
    return null;
  }
}

export function backupState(): BackupState {
  const { dir, source } = chosenDir();
  const last = Number(meta("backup_last") ?? "") || null;
  return { dir, source, sameDisk: sameDisk(dir), last, lastError: meta("backup_error"), list: list(dir) };
}

/** Copie récursive des fichiers absents (ou de taille différente) de `from` vers `to`. Renvoie le nombre copié. */
function syncFiles(from: string, to: string): number {
  if (!existsSync(from)) return 0;
  let n = 0;
  for (const name of readdirSync(from)) {
    const src = path.join(/* turbopackIgnore: true */ from, name);
    const dst = path.join(/* turbopackIgnore: true */ to, name);
    const st = statSync(src);
    if (st.isDirectory()) {
      n += syncFiles(src, dst);
      continue;
    }
    if (existsSync(dst) && statSync(dst).size === st.size) continue;
    mkdirSync(to, { recursive: true });
    copyFileSync(src, dst);
    n++;
  }
  return n;
}

export function runBackup(): { info: BackupInfo; files: number } {
  const { dir } = chosenDir();
  try {
    const base = path.join(/* turbopackIgnore: true */ dir, "base");
    mkdirSync(base, { recursive: true });
    const now = Date.now();
    let id = stamp(now);
    for (let i = 2; existsSync(path.join(/* turbopackIgnore: true */ base, `${id}.sqlite`)); i++) id = `${stamp(now)}-${i}`;
    const target = path.join(/* turbopackIgnore: true */ base, `${id}.sqlite`);
    store().exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
    const files = syncFiles(path.join(/* turbopackIgnore: true */ dataDir(), "fichiers"), path.join(/* turbopackIgnore: true */ dir, "fichiers"));
    if (!existsSync(path.join(/* turbopackIgnore: true */ dir, "LISEZ-MOI.txt")))
      writeFileSync(
        path.join(/* turbopackIgnore: true */ dir, "LISEZ-MOI.txt"),
        "Sauvegardes de REWEAR STUDIO.\r\nbase\\ : une copie de la base par jour (les 7 dernieres).\r\nfichiers\\ : les photos.\r\nPour restaurer : REWEAR > Reglages > IA et services > Sauvegardes.\r\nLes cles API ne sont jamais copiees ici.\r\n",
      );
    for (const old of list(dir).slice(KEEP)) rmSync(path.join(/* turbopackIgnore: true */ base, `${old.id}.sqlite`), { force: true });
    setMeta("backup_last", String(now));
    setMeta("backup_error", "");
    const st = statSync(target);
    return { info: { id, at: st.mtimeMs, bytes: st.size }, files };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    setMeta("backup_error", `Sauvegarde impossible dans ${dir} : ${msg.slice(0, 200)}`);
    throw e;
  }
}

/** Sauvegarde automatique : une fois par jour, appelée par la minuterie du serveur. */
export function maybeAutoBackup(now = Date.now()) {
  if (!storageEnabled()) return;
  const last = Number(meta("backup_last") ?? "") || 0;
  if (now - last < DAY) return;
  // une erreur récente : on réessaie au plus toutes les 6 heures
  const failedAt = Number(meta("backup_failed_at") ?? "") || 0;
  if (now - failedAt < 6 * 3600_000) return;
  try {
    runBackup();
  } catch (e) {
    setMeta("backup_failed_at", String(now));
    console.warn("[rewear] sauvegarde automatique impossible", e);
  }
}

/** Choisit le dossier des sauvegardes (vide : dossier par défaut). Vérifie qu'on peut y écrire. */
export function setBackupDir(dir: string): BackupState {
  const clean = dir.trim();
  if (!clean) {
    setMeta("backup_dir", "");
    return backupState();
  }
  if (!path.isAbsolute(clean)) throw new Error("Indiquez un chemin complet, par exemple E:\\Sauvegardes REWEAR.");
  mkdirSync(clean, { recursive: true });
  const probe = path.join(clean, `.essai-${process.pid}`);
  writeFileSync(probe, "ok");
  rmSync(probe, { force: true });
  setMeta("backup_dir", clean);
  return backupState();
}

/**
 * Restaure une sauvegarde : sauvegarde de sécurité de l'état actuel, puis remplacement de la base
 * et retour des photos manquantes. Tout est synchrone : aucune autre requête ne s'intercale.
 */
export function restoreBackup(id: string): { safety: string; files: number } {
  if (!/^\d{4}-\d{2}-\d{2}_\d{2}h\d{2}(-\d+)?$/.test(id)) throw new Error("Sauvegarde inconnue.");
  const { dir } = chosenDir();
  const snapshot = path.join(/* turbopackIgnore: true */ dir, "base", `${id}.sqlite`);
  if (!existsSync(snapshot)) throw new Error("Sauvegarde introuvable.");
  const safety = runBackup().info.id;
  const keepDir = meta("backup_dir");
  closeStore();
  const data = dataDir();
  for (const f of ["rewear.sqlite-wal", "rewear.sqlite-shm"]) rmSync(path.join(/* turbopackIgnore: true */ data, f), { force: true });
  copyFileSync(snapshot, path.join(/* turbopackIgnore: true */ data, "rewear.sqlite"));
  const files = syncFiles(path.join(/* turbopackIgnore: true */ dir, "fichiers"), path.join(/* turbopackIgnore: true */ data, "fichiers"));
  // le dossier de sauvegarde choisi fait partie des réglages : on le garde
  if (keepDir) setMeta("backup_dir", keepDir);
  setMeta("backup_last", String(Date.now()));
  return { safety, files };
}
