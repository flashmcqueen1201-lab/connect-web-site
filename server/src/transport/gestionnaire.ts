import type { SiteConfig } from "../config.ts";
import { ouvrirFtp } from "./ftp.ts";
import { ouvrirSftp } from "./sftp.ts";
import { ErreurIntrouvable, type Transport } from "./types.ts";

const CODES_RESEAU = new Set(["ECONNRESET", "ETIMEDOUT", "EPIPE", "ECONNABORTED", "ENOTCONN", "ERR_STREAM_DESTROYED"]);

/** L'erreur ressemble-t-elle à une connexion coupée (et non à une vraie erreur de fichier) ? */
export function estCoupure(e: unknown): boolean {
  if (e instanceof ErreurIntrouvable) return false;
  const err = e as { code?: unknown; message?: unknown };
  if (typeof err?.code === "string" && CODES_RESEAU.has(err.code)) return true;
  if (err?.code === 421) return true;
  const msg = String(err?.message ?? "");
  return /Client is closed|No SFTP connection|Not connected|socket hang up|ECONNRESET|ETIMEDOUT|EPIPE|^421 /i.test(msg);
}

export function ouvrirSelonProtocole(site: SiteConfig): Promise<Transport> {
  return site.protocole === "sftp" ? ouvrirSftp(site) : ouvrirFtp(site);
}

interface Etat {
  site: SiteConfig;
  transport?: Transport;
  file: Promise<unknown>;
  minuteur?: ReturnType<typeof setTimeout>;
}

const METHODES = [
  "stat",
  "lister",
  "lire",
  "ecrire",
  "envoyerFichier",
  "telechargerFichier",
  "creerDossier",
  "renommer",
  "supprimerFichier",
  "supprimerDossier",
] as const;

/** Une connexion par site : opérations sérialisées, une reconnexion en cas de coupure, fermeture après inactivité. */
export class GestionnaireConnexions {
  private readonly etats = new Map<string, Etat>();
  private readonly ouvrir: (site: SiteConfig) => Promise<Transport>;
  private readonly delai: number;

  constructor(ouvrir: (site: SiteConfig) => Promise<Transport>, delaiInactiviteMs = 60_000) {
    this.ouvrir = ouvrir;
    this.delai = delaiInactiviteMs;
  }

  private cle(site: SiteConfig) {
    return JSON.stringify([site.nom, site.protocole, site.hote, site.port, site.utilisateur, site.motDePasse, site.cleePrivee]);
  }

  private async fermerEtat(etat: Etat) {
    const t = etat.transport;
    etat.transport = undefined;
    if (t) {
      try {
        await t.fermer();
      } catch {
        /* déjà fermée */
      }
    }
  }

  private armerMinuteur(etat: Etat) {
    if (etat.minuteur) clearTimeout(etat.minuteur);
    etat.minuteur = setTimeout(() => {
      etat.minuteur = undefined;
      etat.file = etat.file.then(() => this.fermerEtat(etat));
    }, this.delai);
    (etat.minuteur as { unref?: () => void }).unref?.();
  }

  private executer<T>(etat: Etat, op: (t: Transport) => Promise<T>): Promise<T> {
    const tache = etat.file.then(async () => {
      try {
        etat.transport ??= await this.ouvrir(etat.site);
        try {
          return await op(etat.transport);
        } catch (e) {
          if (!estCoupure(e)) throw e;
          await this.fermerEtat(etat);
          etat.transport = await this.ouvrir(etat.site);
          return await op(etat.transport);
        }
      } finally {
        this.armerMinuteur(etat);
      }
    });
    etat.file = tache.catch(() => undefined);
    return tache;
  }

  async obtenir(site: SiteConfig): Promise<Transport> {
    const cle = this.cle(site);
    let etat = this.etats.get(cle);
    if (!etat) {
      etat = { site, file: Promise.resolve() };
      this.etats.set(cle, etat);
    }
    const e = etat;
    const enveloppe = { fermer: async () => {} } as Transport;
    for (const m of METHODES) {
      (enveloppe as any)[m] = (...args: unknown[]) => this.executer(e, (t) => (t as any)[m](...args));
    }
    return enveloppe;
  }

  async fermerTout(): Promise<void> {
    for (const etat of this.etats.values()) {
      if (etat.minuteur) clearTimeout(etat.minuteur);
      await etat.file;
      await this.fermerEtat(etat);
    }
    this.etats.clear();
  }
}
