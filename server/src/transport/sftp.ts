import fs from "node:fs";
import path from "node:path";
import SftpClient from "ssh2-sftp-client";
import type { SiteConfig } from "../config.ts";
import { ErreurIntrouvable, type Entree, type Transport } from "./types.ts";

class TransportSftp implements Transport {
  private readonly c: SftpClient;
  constructor(c: SftpClient) {
    this.c = c;
  }

  async stat(chemin: string): Promise<Entree | null> {
    const type = await this.c.exists(chemin);
    if (!type) return null;
    const s = await this.c.stat(chemin);
    return {
      nom: path.posix.basename(chemin) || "/",
      type: s.isDirectory ? "dossier" : "fichier",
      taille: s.isDirectory ? 0 : s.size,
      date: s.modifyTime ? new Date(s.modifyTime).toISOString() : undefined,
    };
  }

  async lister(chemin: string): Promise<Entree[]> {
    const type = await this.c.exists(chemin);
    if (!type) throw new ErreurIntrouvable(chemin);
    if (type !== "d") throw new Error(`${chemin} n'est pas un dossier`);
    return (await this.c.list(chemin))
      .filter((f) => f.name !== "." && f.name !== "..")
      .map((f) => ({
        nom: f.name,
        type: f.type === "d" ? ("dossier" as const) : ("fichier" as const),
        taille: f.type === "d" ? 0 : f.size,
        date: f.modifyTime ? new Date(f.modifyTime).toISOString() : undefined,
      }));
  }

  async lire(chemin: string): Promise<Buffer> {
    if (!(await this.c.exists(chemin))) throw new ErreurIntrouvable(chemin);
    return (await this.c.get(chemin)) as Buffer;
  }

  private async preparerParent(chemin: string) {
    const parent = path.posix.dirname(chemin);
    if (parent !== "/" && !(await this.c.exists(parent))) await this.c.mkdir(parent, true);
  }

  async ecrire(chemin: string, contenu: Buffer): Promise<void> {
    await this.preparerParent(chemin);
    await this.c.put(contenu, chemin);
  }

  async envoyerFichier(local: string, distant: string): Promise<void> {
    await this.preparerParent(distant);
    await this.c.put(fs.createReadStream(local), distant);
  }

  async telechargerFichier(distant: string, local: string): Promise<void> {
    if (!(await this.c.exists(distant))) throw new ErreurIntrouvable(distant);
    fs.mkdirSync(path.dirname(local), { recursive: true });
    await this.c.get(distant, fs.createWriteStream(local));
  }

  async creerDossier(chemin: string): Promise<void> {
    if (!(await this.c.exists(chemin))) await this.c.mkdir(chemin, true);
  }

  async renommer(de: string, vers: string): Promise<void> {
    await this.preparerParent(vers);
    await this.c.rename(de, vers);
  }

  async supprimerFichier(chemin: string): Promise<void> {
    if (!(await this.c.exists(chemin))) throw new ErreurIntrouvable(chemin);
    await this.c.delete(chemin);
  }

  async supprimerDossier(chemin: string): Promise<void> {
    if ((await this.lister(chemin)).length > 0) throw new Error(`Le dossier ${chemin} n'est pas vide`);
    await this.c.rmdir(chemin, false);
  }

  async fermer(): Promise<void> {
    await this.c.end();
  }
}

export async function ouvrirSftp(site: SiteConfig): Promise<Transport> {
  if (!site.motDePasse && !site.cleePrivee)
    throw new Error(`Le site "${site.nom}" n'a ni mot de passe ni clé privée dans sites.json.`);
  // Callbacks silencieux : par défaut la bibliothèque écrit sur la sortie standard, ce qui casserait le protocole MCP.
  const c = new SftpClient("sftp", { error: () => {}, end: () => {}, close: () => {} });
  try {
    await c.connect({
      host: site.hote,
      port: site.port,
      username: site.utilisateur,
      password: site.motDePasse,
      privateKey: site.cleePrivee ? fs.readFileSync(site.cleePrivee) : undefined,
      readyTimeout: 30_000,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    const propre = site.motDePasse ? msg.split(site.motDePasse).join("***") : msg;
    throw new Error(`Connexion SFTP à ${site.hote} impossible : ${propre}`);
  }
  return new TransportSftp(c);
}
