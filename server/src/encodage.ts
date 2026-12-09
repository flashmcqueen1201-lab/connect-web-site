/** "windows-1252" couvre l'ISO-8859-1 (Latin-1) des vieux sites, plus € œ ’ … — utilisés en français. */
export type Encodage = "utf-8" | "windows-1252";

export const TAILLE_MAX_LECTURE = 1_048_576;

export function estBinaire(buf: Buffer): boolean {
  return buf.subarray(0, 8192).includes(0);
}

// Table inverse caractère → octet, construite à partir du décodeur windows-1252 de Node.
const VERS_1252 = (() => {
  const d = new TextDecoder("windows-1252");
  const table = new Map<string, number>();
  for (let b = 0; b < 256; b++) table.set(d.decode(Uint8Array.of(b)), b);
  return table;
})();

export function decoder(buf: Buffer): { texte: string; encodage: Encodage } {
  try {
    const texte = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(buf);
    return { texte, encodage: "utf-8" };
  } catch {
    return { texte: new TextDecoder("windows-1252").decode(buf), encodage: "windows-1252" };
  }
}

/** Le texte peut-il être écrit dans cet encodage sans perte ? */
export function encodable(texte: string, encodage: Encodage): boolean {
  if (encodage === "utf-8") return true;
  for (const ch of texte) if (!VERS_1252.has(ch)) return false;
  return true;
}

/** Remplace les caractères impossibles en windows-1252 par des entités HTML numériques (&#8594;). */
export function versEntites(texte: string): string {
  let r = "";
  for (const ch of texte) r += VERS_1252.has(ch) ? ch : `&#${ch.codePointAt(0)};`;
  return r;
}

export function encoder(texte: string, encodage: Encodage): Buffer {
  if (encodage === "utf-8") return Buffer.from(texte, "utf8");
  const octets: number[] = [];
  for (const ch of texte) {
    const b = VERS_1252.get(ch);
    if (b === undefined) throw new Error(`Le caractère « ${ch} » n'existe pas en windows-1252.`);
    octets.push(b);
  }
  return Buffer.from(octets);
}
