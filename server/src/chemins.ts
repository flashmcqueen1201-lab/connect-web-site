import path from "node:path";

export class ErreurChemin extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErreurChemin";
  }
}

/** Transforme un chemin donné par Claude en chemin distant absolu, confiné dans `racine`. */
export function resoudreChemin(racine: string, chemin: string): string {
  let brut = (chemin ?? "").replace(/\\/g, "/");
  // Chemin absolu du serveur déjà dans la racine (« /www/index.html » quand la racine est /www) : on ne double pas.
  if (racine !== "/" && brut.startsWith("/") && (brut === racine || brut.startsWith(racine + "/"))) {
    brut = brut.slice(racine.length);
  }
  const relatif = brut.replace(/^\/+/, "");
  // On normalise le chemin relatif seul, pour détecter une sortie de la racine.
  const norm = path.posix.normalize(relatif === "" ? "." : relatif);
  if (racine !== "/" && (norm === ".." || norm.startsWith("../"))) {
    throw new ErreurChemin(`Chemin refusé : "${chemin}" sort du dossier du site (${racine}).`);
  }
  const absolu = path.posix.normalize(path.posix.join(racine, norm));
  const sansSlash = absolu.length > 1 && absolu.endsWith("/") ? absolu.slice(0, -1) : absolu;
  if (racine !== "/" && sansSlash !== racine && !sansSlash.startsWith(racine + "/")) {
    throw new ErreurChemin(`Chemin refusé : "${chemin}" sort du dossier du site (${racine}).`);
  }
  return sansSlash;
}

export function cheminRelatif(racine: string, absolu: string): string {
  const r = path.posix.relative(racine, absolu);
  return r === "" ? "." : r;
}
