/**
 * Heure de prise de vue lue dans les métadonnées EXIF (JPEG et HEIC), sans dépendance.
 * Sert uniquement à ranger et regrouper les photos à l'import ; les métadonnées ne sont jamais exportées.
 */
export async function readCaptureTime(file: Blob): Promise<number | null> {
  try {
    const SPAN = 512 * 1024;
    // JPEG : au début du fichier. HEIC : souvent au début, parfois à la fin (après l'image)
    const parts = [file.slice(0, SPAN)];
    if (file.size > SPAN) parts.push(file.slice(Math.max(SPAN, file.size - SPAN)));
    for (const part of parts) {
      const bytes = new Uint8Array(await part.arrayBuffer());
      const tiff = findTiff(bytes);
      if (tiff >= 0) {
        const t = parseDateTime(bytes, tiff);
        if (t != null) return t;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** Position de l'en-tête TIFF qui suit « Exif\0\0 » (segment APP1 du JPEG ou bloc Exif du HEIC). */
function findTiff(b: Uint8Array): number {
  for (let i = 0; i + 10 < b.length; i++) {
    if (b[i] === 0x45 && b[i + 1] === 0x78 && b[i + 2] === 0x69 && b[i + 3] === 0x66 && b[i + 4] === 0 && b[i + 5] === 0) {
      const t = i + 6;
      const ii = b[t] === 0x49 && b[t + 1] === 0x49 && b[t + 2] === 0x2a && b[t + 3] === 0;
      const mm = b[t] === 0x4d && b[t + 1] === 0x4d && b[t + 2] === 0 && b[t + 3] === 0x2a;
      if (ii || mm) return t;
    }
  }
  return -1;
}

function parseDateTime(b: Uint8Array, t: number): number | null {
  const le = b[t] === 0x49;
  const u16 = (o: number) => (le ? b[t + o] | (b[t + o + 1] << 8) : (b[t + o] << 8) | b[t + o + 1]);
  const u32 = (o: number) => (le ? (b[t + o] | (b[t + o + 1] << 8) | (b[t + o + 2] << 16) | (b[t + o + 3] << 24)) >>> 0 : ((b[t + o] << 24) | (b[t + o + 1] << 16) | (b[t + o + 2] << 8) | b[t + o + 3]) >>> 0);
  const inRange = (o: number, n: number) => t + o + n <= b.length;

  const readIfd = (off: number) => {
    const tags = new Map<number, number>();
    if (!inRange(off, 2)) return tags;
    const n = u16(off);
    for (let k = 0; k < n; k++) {
      const e = off + 2 + k * 12;
      if (!inRange(e, 12)) break;
      tags.set(u16(e), e);
    }
    return tags;
  };
  const ascii = (entry: number) => {
    const count = u32(entry + 4);
    // au-delà de 4 octets, la valeur est ailleurs dans le bloc TIFF ; sinon elle est dans l'entrée
    const start = count > 4 ? u32(entry + 8) : entry + 8;
    if (!inRange(start, Math.min(count, 19))) return null;
    let s = "";
    for (let k = 0; k < Math.min(count, 19); k++) s += String.fromCharCode(b[t + start + k]);
    return s;
  };

  const ifd0 = readIfd(u32(4));
  let raw: string | null = null;
  const exifPtr = ifd0.get(0x8769);
  if (exifPtr != null) {
    const exif = readIfd(u32(exifPtr + 8));
    const dto = exif.get(0x9003) ?? exif.get(0x9004);
    if (dto != null) raw = ascii(dto);
  }
  if (!raw) {
    const dt = ifd0.get(0x0132);
    if (dt != null) raw = ascii(dt);
  }
  // « 2026:11:11 10:32:05 » : heure locale de l'appareil
  const m = raw?.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/);
  if (!m) return null;
  const ms = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime();
  return Number.isFinite(ms) && +m[1] > 1990 ? ms : null;
}
