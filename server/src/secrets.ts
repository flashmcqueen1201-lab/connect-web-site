/** Remplace chaque secret (3 caractères ou plus) par "***". */
export function masquer(texte: string, secrets: (string | undefined)[]): string {
  let r = texte;
  for (const s of secrets) {
    if (!s || s.length < 3) continue;
    r = r.split(s).join("***");
  }
  return r;
}
