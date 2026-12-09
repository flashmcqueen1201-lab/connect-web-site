import path from "node:path";
import fs from "node:fs";
import { Readable, Writable } from "node:stream";
import { Client, FileType, FTPError, type FileInfo } from "basic-ftp";
import type { SiteConfig } from "../config.ts";
import { ErreurIntrouvable, type Entree, type Transport } from "./types.ts";

const introuvable = (e: unknown) => e instanceof FTPError && e.code === 550;

function versEntree(f: FileInfo): Entree {
  return {
    nom: f.name,
    type: f.type === FileType.Directory ? "dossier" : "fichier",
    taille: f.type === FileType.Directory ? 0 : f.size,
    date: f.modifiedAt ? f.modifiedAt.toISOString() : undefined,
  };
}

class TransportFtp implements Transport {
  private readonly client: Client;
  constructor(client: Client) {
    this.client = client;
  }

  /** Liste via CWD + LIST : plus fiable que "LIST chemin" pour les noms avec espaces. */
  private async listerBrut(chemin: string): Promise<FileInfo[]> {
    await this.client.cd(chemin);
    try {
      return (await this.client.list()).filter((f) => f.name !== "." && f.name !== "..");
    } finally {
      await this.client.cd("/");
    }
  }

  async stat(chemin: string): Promise<Entree | null> {
    if (chemin === "/") return { nom: "/", type: "dossier", taille: 0 };
    try {
      const liste = await this.listerBrut(path.posix.dirname(chemin));
      const f = liste.find((x) => x.name === path.posix.basename(chemin));
      return f ? versEntree(f) : null;
    } catch (e) {
      if (introuvable(e)) return null;
      throw e;
    }
  }

  async lister(chemin: string): Promise<Entree[]> {
    try {
      return (await this.listerBrut(chemin)).map(versEntree);
    } catch (e) {
      if (introuvable(e)) {
        const s = await this.stat(chemin);
        if (s?.type === "fichier") throw new Error(`${chemin} n'est pas un dossier`);
        throw new ErreurIntrouvable(chemin);
      }
      throw e;
    }
  }

  async lire(chemin: string): Promise<Buffer> {
    const morceaux: Buffer[] = [];
    const sortie = new Writable({
      write(chunk, _enc, cb) {
        morceaux.push(Buffer.from(chunk));
        cb();
      },
    });
    try {
      await this.client.downloadTo(sortie, chemin);
    } catch (e) {
      if (introuvable(e)) throw new ErreurIntrouvable(chemin);
      throw e;
    }
    return Buffer.concat(morceaux);
  }

  private async preparerParent(chemin: string) {
    const parent = path.posix.dirname(chemin);
    if (parent !== "/") {
      await this.client.ensureDir(parent);
      await this.client.cd("/");
    }
  }

  async ecrire(chemin: string, contenu: Buffer): Promise<void> {
    await this.preparerParent(chemin);
    await this.client.uploadFrom(Readable.from([contenu]), chemin);
  }

  async envoyerFichier(local: string, distant: string): Promise<void> {
    await this.preparerParent(distant);
    await this.client.uploadFrom(fs.createReadStream(local), distant);
  }

  async telechargerFichier(distant: string, local: string): Promise<void> {
    fs.mkdirSync(path.dirname(local), { recursive: true });
    try {
      await this.client.downloadTo(local, distant);
    } catch (e) {
      if (introuvable(e)) throw new ErreurIntrouvable(distant);
      throw e;
    }
  }

  async creerDossier(chemin: string): Promise<void> {
    if (chemin === "/") return;
    await this.client.ensureDir(chemin);
    await this.client.cd("/");
  }

  async renommer(de: string, vers: string): Promise<void> {
    await this.preparerParent(vers);
    await this.client.rename(de, vers);
  }

  async supprimerFichier(chemin: string): Promise<void> {
    try {
      await this.client.remove(chemin);
    } catch (e) {
      if (introuvable(e) && !(await this.stat(chemin))) throw new ErreurIntrouvable(chemin);
      throw e;
    }
  }

  async supprimerDossier(chemin: string): Promise<void> {
    if ((await this.lister(chemin)).length > 0) throw new Error(`Le dossier ${chemin} n'est pas vide`);
    await this.client.removeEmptyDir(chemin);
  }

  async fermer(): Promise<void> {
    this.client.close();
  }
}

export async function ouvrirFtp(site: SiteConfig): Promise<Transport> {
  if (!site.motDePasse) throw new Error(`Le site "${site.nom}" n'a pas de mot de passe FTP dans sites.json.`);
  const client = new Client(30_000);
  try {
    await client.access({
      host: site.hote,
      port: site.port,
      user: site.utilisateur,
      password: site.motDePasse,
      secure: site.protocole === "ftps",
    });
  } catch (e) {
    client.close();
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`Connexion FTP à ${site.hote} impossible : ${msg.split(site.motDePasse).join("***")}`);
  }
  try {
    await client.send("OPTS UTF8 ON");
  } catch {
    /* serveur sans UTF-8 explicite : on continue */
  }
  return new TransportFtp(client);
}

