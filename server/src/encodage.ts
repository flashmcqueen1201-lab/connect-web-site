export type Encodage = "utf-8" | "latin1";

export const TAILLE_MAX_LECTURE = 1_048_576;

export function estBinaire(buf: Buffer): boolean {
  return buf.subarray(0, 8192).includes(0);
}

export function decoder(buf: Buffer): { texte: string; encodage: Encodage } {
  try {
    const texte = new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(buf);
    return { texte, encodage: "utf-8" };
  } catch {
    return { texte: buf.toString("latin1"), encodage: "latin1" };
  }
}

export function encoder(texte: string, encodage: Encodage): Buffer {
  return Buffer.from(texte, encodage === "latin1" ? "latin1" : "utf8");
}
