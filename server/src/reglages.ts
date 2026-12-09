import fs from "node:fs/promises";
import path from "node:path";
import { MOT_DE_PASSE_FICTIF, type Protocole } from "./config.ts";

/** Champs non secrets d'un site. */
export interface ChampsSite {
  nom: string;
  protocole: Protocole;
  hote: string;
  port?: number;
  utilisateur: string;
  racine?: string;
  url?: string;
  parDefaut?: boolean;
}

type Donnees = { defaut?: string; sites: Record<string, Record<string, unknown>> };

async function lireDonnees(fichier: string): Promise<Donnees | null> {
  let brut: string;
  try {
    brut = await fs.readFile(fichier, "utf8");
  } catch {
    return null;
  }
  let donnees: Donnees;
  try {
    donnees = JSON.parse(brut.replace(/^﻿/, ""));
  } catch {
    // Jamais le contenu du fichier dans un message : il contient des mots de passe.
    throw new Error(
      `Le fichier ${fichier} existe mais n'est pas du JSON valide ; il n'a pas été modifié. Ouvrez-le pour le corriger (guillemets, virgules, accolades).`,
    );
  }
  if (typeof donnees !== "object" || donnees === null || typeof donnees.sites !== "object" || donnees.sites === null)
    throw new Error(`Le fichier ${fichier} n'a pas d'objet "sites" ; il n'a pas été modifié.`);
  return donnees;
}

/**
 * Ajoute ou met à jour un site. Le mot de passe n'est remplacé que s'il est fourni ;
 * sinon l'ancien est gardé, ou la valeur fictive est mise pour un nouveau site.
 */
export async function enregistrerSite(
  fichier: string,
  a: ChampsSite,
  motDePasse?: string,
): Promise<{ nouveau: boolean; aRemplir: boolean }> {
  if (!/^[\w.-]+$/.test(a.nom))
    throw new Error("Le nom du site ne doit contenir que des lettres, chiffres, tirets, points ou soulignés.");
  const donnees = (await lireDonnees(fichier)) ?? { sites: {} };
  const existant = donnees.sites[a.nom] ?? {};
  const site: Record<string, unknown> = { ...existant, protocole: a.protocole, hote: a.hote, utilisateur: a.utilisateur };
  if (a.port !== undefined) site.port = a.port;
  else delete site.port;
  if (a.racine !== undefined) site.racine = a.racine;
  if (a.url !== undefined) site.url = a.url;
  if (motDePasse) site.motDePasse = motDePasse;
  else if (site.motDePasse === undefined && site.cleePrivee === undefined) site.motDePasse = MOT_DE_PASSE_FICTIF;
  donnees.sites[a.nom] = site;
  if (a.parDefaut || !donnees.defaut) donnees.defaut = a.nom;
  await fs.mkdir(path.dirname(fichier), { recursive: true });
  await fs.writeFile(fichier, JSON.stringify(donnees, null, 2) + "\n", "utf8");
  return { nouveau: Object.keys(existant).length === 0, aRemplir: site.motDePasse === MOT_DE_PASSE_FICTIF };
}

/** Le site demandé (ou celui par défaut), sans aucun secret, pour pré-remplir un formulaire. */
export async function lireSiteSansSecret(
  fichier: string,
  nom?: string,
): Promise<(ChampsSite & { aUnMotDePasse: boolean }) | null> {
  const donnees = await lireDonnees(fichier);
  if (!donnees) return null;
  const choisi = nom ?? donnees.defaut ?? Object.keys(donnees.sites)[0];
  const s = choisi ? donnees.sites[choisi] : undefined;
  if (!s) return null;
  const texte = (v: unknown) => (typeof v === "string" ? v : undefined);
  const mdp = texte(s.motDePasse);
  return {
    nom: choisi!,
    protocole: (["ftp", "ftps", "sftp"].includes(String(s.protocole)) ? s.protocole : "ftp") as Protocole,
    hote: texte(s.hote) ?? "",
    port: typeof s.port === "number" ? s.port : undefined,
    utilisateur: texte(s.utilisateur) ?? "",
    racine: texte(s.racine),
    url: texte(s.url),
    aUnMotDePasse: Boolean((mdp && mdp !== MOT_DE_PASSE_FICTIF) || s.cleePrivee),
  };
}

/** « https://www.ma-boulangerie.fr/ » → « ma-boulangerie ». */
export function nomDepuisUrl(url: string): string {
  const hote = url.trim().replace(/^[a-z]+:\/\//i, "").split(/[/?#:]/)[0].replace(/^www\./i, "");
  const nom = hote.split(".")[0].toLowerCase().replace(/[^\w-]/g, "");
  return nom || "monsite";
}
