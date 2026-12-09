export interface Entree {
  nom: string;
  type: "fichier" | "dossier";
  taille: number;
  /** Date ISO, si le serveur la fournit. */
  date?: string;
}

export class ErreurIntrouvable extends Error {
  constructor(chemin: string) {
    super(`Introuvable sur le site : ${chemin}`);
    this.name = "ErreurIntrouvable";
  }
}

/** Accès aux fichiers distants. Tous les chemins sont absolus et déjà confinés. */
export interface Transport {
  stat(chemin: string): Promise<Entree | null>;
  lister(chemin: string): Promise<Entree[]>;
  lire(chemin: string): Promise<Buffer>;
  /** Crée les dossiers parents si besoin. */
  ecrire(chemin: string, contenu: Buffer): Promise<void>;
  /** Crée les dossiers parents si besoin. */
  envoyerFichier(local: string, distant: string): Promise<void>;
  telechargerFichier(distant: string, local: string): Promise<void>;
  /** Récursif, sans erreur si le dossier existe. */
  creerDossier(chemin: string): Promise<void>;
  renommer(de: string, vers: string): Promise<void>;
  supprimerFichier(chemin: string): Promise<void>;
  /** Dossier vide uniquement. */
  supprimerDossier(chemin: string): Promise<void>;
  fermer(): Promise<void>;
}
