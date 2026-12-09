import fs from "node:fs/promises";
import path from "node:path";

export type Action = "ecrire" | "envoyer" | "renommer" | "supprimer" | "restaurer";

export interface EntreeJournal {
  id: string;
  date: string;
  action: Action;
  /** Chemin relatif à la racine du site. */
  chemin: string;
  taille: number;
}

const deux = (n: number) => String(n).padStart(2, "0");

function horodatage(d: Date): string {
  return (
    `${d.getFullYear()}-${deux(d.getMonth() + 1)}-${deux(d.getDate())}_` +
    `${deux(d.getHours())}-${deux(d.getMinutes())}-${deux(d.getSeconds())}-${String(d.getMilliseconds()).padStart(3, "0")}`
  );
}

/** Nom de fichier local sûr sous Windows (caractères interdits remplacés). */
function cheminLocalSur(chemin: string): string[] {
  return chemin
    .split("/")
    .filter((p) => p && p !== "." && p !== "..")
    .map((p) => p.replace(/[<>:"|?*\x00-\x1f]/g, "_").replace(/[. ]+$/, (m) => "_".repeat(m.length)));
}

export class Sauvegardes {
  private readonly dossier: string;

  constructor(dossierBase: string, nomSite: string) {
    this.dossier = path.join(dossierBase, nomSite.replace(/[<>:"/\\|?*\x00-\x1f]/g, "_"));
  }

  private get journal() {
    return path.join(this.dossier, "journal.jsonl");
  }

  private fichier(id: string, chemin: string) {
    return path.join(this.dossier, id, ...cheminLocalSur(chemin));
  }

  async sauvegarder(chemin: string, contenu: Buffer, action: Action): Promise<EntreeJournal> {
    await fs.mkdir(this.dossier, { recursive: true });
    const date = new Date();
    const base = horodatage(date);
    let id = base;
    // Réserve l'identifiant de façon atomique (mkdir échoue s'il existe déjà).
    for (let n = 2; ; n++) {
      try {
        await fs.mkdir(path.join(this.dossier, id));
        break;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
        id = `${base}-${n}`;
      }
    }
    const f = this.fichier(id, chemin);
    await fs.mkdir(path.dirname(f), { recursive: true });
    await fs.writeFile(f, contenu);
    const entree: EntreeJournal = { id, date: date.toISOString(), action, chemin, taille: contenu.length };
    await fs.appendFile(this.journal, JSON.stringify(entree) + "\n", "utf8");
    return entree;
  }

  async lister(chemin?: string): Promise<EntreeJournal[]> {
    let brut: string;
    try {
      brut = await fs.readFile(this.journal, "utf8");
    } catch {
      return [];
    }
    const entrees: EntreeJournal[] = [];
    for (const ligne of brut.split("\n")) {
      if (!ligne.trim()) continue;
      try {
        entrees.push(JSON.parse(ligne));
      } catch {
        /* ligne abîmée : ignorée */
      }
    }
    return entrees.filter((e) => chemin === undefined || e.chemin === chemin).reverse();
  }

  async lire(id: string): Promise<{ entree: EntreeJournal; contenu: Buffer }> {
    const entree = (await this.lister()).find((e) => e.id === id);
    if (!entree) throw new Error(`Sauvegarde "${id}" introuvable. Utilisez lister_sauvegardes pour voir les identifiants.`);
    try {
      return { entree, contenu: await fs.readFile(this.fichier(id, entree.chemin)) };
    } catch {
      throw new Error(`Sauvegarde "${id}" introuvable sur le disque (fichier supprimé ?).`);
    }
  }
}
