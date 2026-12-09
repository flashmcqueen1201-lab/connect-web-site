import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { z } from "zod";

export type Protocole = "ftp" | "ftps" | "sftp";

export interface SiteConfig {
  nom: string;
  protocole: Protocole;
  hote: string;
  port: number;
  utilisateur: string;
  motDePasse?: string;
  cleePrivee?: string;
  racine: string;
  url?: string;
}

export interface Config {
  defaut?: string;
  sites: Record<string, SiteConfig>;
}

export const MOT_DE_PASSE_FICTIF = "À REMPLIR PAR VOUS";

export class ErreurConfig extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ErreurConfig";
  }
}

const COMMANDE = "/connect-web-site:configurer";

export function cheminConfig(): string {
  const env = process.env.CONNECT_WEB_SITE_CONFIG;
  if (env && env.trim()) return env;
  return path.join(os.homedir(), ".connect-web-site", "sites.json");
}

export function dossierDonnees(): string {
  return path.dirname(cheminConfig());
}

const schemaSite = z.object({
  protocole: z.enum(["ftp", "ftps", "sftp"]),
  hote: z.string().min(1),
  port: z.number().int().positive().optional(),
  utilisateur: z.string().min(1),
  motDePasse: z.string().optional(),
  cleePrivee: z.string().optional(),
  racine: z.string().optional(),
  url: z.string().optional(),
});

const schemaConfig = z.object({
  defaut: z.string().optional(),
  sites: z.record(z.string(), z.unknown()),
});

function normaliserRacine(r: string | undefined): string {
  if (!r) return "/";
  let s = r.replace(/\\/g, "/").trim();
  if (!s.startsWith("/")) s = "/" + s;
  s = path.posix.normalize(s);
  if (s.length > 1 && s.endsWith("/")) s = s.slice(0, -1);
  return s;
}

/** Numéro de ligne de l'erreur JSON, sans jamais renvoyer le texte du fichier. */
function ligneErreurJson(brut: string, message: string): number | undefined {
  const lc = /line (\d+) column \d+/.exec(message);
  if (lc) return Number(lc[1]);
  const pos = /position (\d+)/.exec(message);
  let index = pos ? Number(pos[1]) : -1;
  if (index < 0) {
    const extrait = /"(?:\.\.\.)?([\s\S]*?)"(?:\.\.\.)? is not valid JSON/.exec(message)?.[1];
    const jeton = /Unexpected token '([\s\S])'/.exec(message)?.[1];
    if (extrait) {
      const debut = brut.indexOf(extrait);
      if (debut >= 0) index = jeton ? brut.indexOf(jeton, debut) : debut;
    }
  }
  if (index < 0) return undefined;
  return brut.slice(0, index).split("\n").length;
}

export function chargerConfig(chemin: string = cheminConfig()): Config {
  let brut: string;
  try {
    brut = fs.readFileSync(chemin, "utf8");
  } catch {
    throw new ErreurConfig(
      `Aucun site n'est configuré : le fichier de réglages ${chemin} est introuvable. ` +
        `Lancez ${COMMANDE} pour le créer.`,
    );
  }
  let donnees: unknown;
  try {
    donnees = JSON.parse(brut.replace(/^﻿/, ""));
  } catch (e) {
    // Le message de JSON.parse cite un extrait du fichier, qui peut contenir le mot de passe :
    // on n'en garde que le numéro de ligne.
    const ligne = ligneErreurJson(brut, (e as Error).message);
    throw new ErreurConfig(
      `Le fichier de réglages ${path.basename(chemin)} (${chemin}) n'est pas du JSON valide` +
        `${ligne ? ` (ligne ${ligne})` : ""}. Vérifiez les guillemets autour de chaque valeur (mot de passe compris), ` +
        `les virgules et les accolades, ou relancez ${COMMANDE}.`,
    );
  }
  const racine = schemaConfig.safeParse(donnees);
  if (!racine.success) {
    throw new ErreurConfig(
      `Le fichier de réglages ${chemin} doit contenir un objet "sites". Relancez ${COMMANDE}.`,
    );
  }
  const sites: Record<string, SiteConfig> = {};
  for (const [nom, valeur] of Object.entries(racine.data.sites)) {
    const r = schemaSite.safeParse(valeur);
    if (!r.success) {
      const champs = [...new Set(r.error.issues.map((i) => String(i.path[0] ?? "?")))].join(", ");
      throw new ErreurConfig(
        `Le site "${nom}" du fichier ${chemin} est mal rempli (champ : ${champs}). ` +
          `Valeurs attendues : protocole = ftp, ftps ou sftp ; hote et utilisateur obligatoires.`,
      );
    }
    const s = r.data;
    sites[nom] = {
      nom,
      protocole: s.protocole,
      hote: s.hote,
      port: s.port ?? (s.protocole === "sftp" ? 22 : 21),
      utilisateur: s.utilisateur,
      motDePasse: s.motDePasse,
      cleePrivee: s.cleePrivee,
      racine: normaliserRacine(s.racine),
      url: s.url ? s.url.replace(/\/+$/, "") : undefined,
    };
  }
  return { defaut: racine.data.defaut, sites };
}

export function resoudreSite(config: Config, nom?: string): SiteConfig {
  const noms = Object.keys(config.sites);
  if (noms.length === 0) {
    throw new ErreurConfig(`Aucun site n'est configuré. Lancez ${COMMANDE}.`);
  }
  let choisi = nom ?? config.defaut;
  if (!choisi) {
    if (noms.length === 1) choisi = noms[0];
    else
      throw new ErreurConfig(
        `Plusieurs sites sont configurés (${noms.join(", ")}) : précisez lequel, ou ajoutez "defaut" dans sites.json.`,
      );
  }
  const site = config.sites[choisi];
  if (!site) {
    throw new ErreurConfig(`Le site "${choisi}" n'existe pas. Sites configurés : ${noms.join(", ")}.`);
  }
  if (site.motDePasse === MOT_DE_PASSE_FICTIF || (!site.motDePasse && !site.cleePrivee)) {
    throw new ErreurConfig(
      `Le mot de passe du site "${site.nom}" n'est pas encore rempli. Ouvrez le fichier ${cheminConfig()} ` +
        `(sites.json) et remplacez "${MOT_DE_PASSE_FICTIF}" par votre mot de passe FTP.`,
    );
  }
  return site;
}
