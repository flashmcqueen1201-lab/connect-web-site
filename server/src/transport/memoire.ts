import fs from "node:fs/promises";
import path from "node:path";
import { ErreurIntrouvable, type Entree, type Transport } from "./types.ts";

type Noeud = { type: "fichier"; data: Buffer; date: string } | { type: "dossier"; date: string };

/** Transport en mémoire, pour les tests. */
export class TransportMemoire implements Transport {
  readonly noeuds = new Map<string, Noeud>();

  constructor(fichiers: Record<string, string | Buffer> = {}) {
    this.noeuds.set("/", { type: "dossier", date: new Date().toISOString() });
    for (const [c, v] of Object.entries(fichiers)) {
      this.ecrireSync(c, Buffer.isBuffer(v) ? v : Buffer.from(v));
    }
  }

  private ecrireSync(chemin: string, data: Buffer) {
    this.creerDossierSync(path.posix.dirname(chemin));
    const n = this.noeuds.get(chemin);
    if (n?.type === "dossier") throw new Error(`${chemin} est un dossier`);
    this.noeuds.set(chemin, { type: "fichier", data: Buffer.from(data), date: new Date().toISOString() });
  }

  private creerDossierSync(chemin: string) {
    const parties = chemin.split("/").filter(Boolean);
    let c = "";
    for (const p of parties) {
      c += "/" + p;
      const n = this.noeuds.get(c);
      if (n?.type === "fichier") throw new Error(`${c} est un fichier`);
      if (!n) this.noeuds.set(c, { type: "dossier", date: new Date().toISOString() });
    }
  }

  private enfants(chemin: string): string[] {
    const prefixe = chemin === "/" ? "/" : chemin + "/";
    return [...this.noeuds.keys()].filter(
      (k) => k !== chemin && k.startsWith(prefixe) && !k.slice(prefixe.length).includes("/"),
    );
  }

  private entree(chemin: string, n: Noeud): Entree {
    return {
      nom: path.posix.basename(chemin) || "/",
      type: n.type,
      taille: n.type === "fichier" ? n.data.length : 0,
      date: n.date,
    };
  }

  async stat(chemin: string) {
    const n = this.noeuds.get(chemin);
    return n ? this.entree(chemin, n) : null;
  }

  async lister(chemin: string) {
    const n = this.noeuds.get(chemin);
    if (!n) throw new ErreurIntrouvable(chemin);
    if (n.type !== "dossier") throw new Error(`${chemin} n'est pas un dossier`);
    return this.enfants(chemin)
      .sort()
      .map((k) => this.entree(k, this.noeuds.get(k)!));
  }

  async lire(chemin: string) {
    const n = this.noeuds.get(chemin);
    if (!n) throw new ErreurIntrouvable(chemin);
    if (n.type !== "fichier") throw new Error(`${chemin} est un dossier`);
    return Buffer.from(n.data);
  }

  async ecrire(chemin: string, contenu: Buffer) {
    this.ecrireSync(chemin, contenu);
  }

  async envoyerFichier(local: string, distant: string) {
    this.ecrireSync(distant, await fs.readFile(local));
  }

  async telechargerFichier(distant: string, local: string) {
    const data = await this.lire(distant);
    await fs.mkdir(path.dirname(local), { recursive: true });
    await fs.writeFile(local, data);
  }

  async creerDossier(chemin: string) {
    this.creerDossierSync(chemin);
  }

  async renommer(de: string, vers: string) {
    const n = this.noeuds.get(de);
    if (!n) throw new ErreurIntrouvable(de);
    this.creerDossierSync(path.posix.dirname(vers));
    for (const k of [...this.noeuds.keys()]) {
      if (k === de || k.startsWith(de + "/")) {
        const v = this.noeuds.get(k)!;
        this.noeuds.delete(k);
        this.noeuds.set(vers + k.slice(de.length), v);
      }
    }
  }

  async supprimerFichier(chemin: string) {
    const n = this.noeuds.get(chemin);
    if (!n) throw new ErreurIntrouvable(chemin);
    if (n.type !== "fichier") throw new Error(`${chemin} est un dossier`);
    this.noeuds.delete(chemin);
  }

  async supprimerDossier(chemin: string) {
    const n = this.noeuds.get(chemin);
    if (!n) throw new ErreurIntrouvable(chemin);
    if (n.type !== "dossier") throw new Error(`${chemin} n'est pas un dossier`);
    if (this.enfants(chemin).length > 0) throw new Error(`Le dossier ${chemin} n'est pas vide`);
    this.noeuds.delete(chemin);
  }

  async fermer() {}
}
