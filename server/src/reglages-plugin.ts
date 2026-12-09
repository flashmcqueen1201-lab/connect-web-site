import fs from "node:fs";
import { chargerConfig, cheminConfig, type Config, type Protocole, type SiteConfig } from "./config.ts";
import { nomDepuisUrl } from "./reglages.ts";

/**
 * Site rempli via le bouton « Configurer » du plugin dans Claude Code.
 * Claude Code passe ces valeurs au serveur par des variables d'environnement
 * (voir .mcp.json) ; le mot de passe est gardé dans le coffre sécurisé du système.
 */
export function siteDepuisEnv(env: Record<string, string | undefined>): SiteConfig | null {
  const val = (k: string) => {
    const v = (env[k] ?? "").trim();
    return v.startsWith("${") ? "" : v; // valeur non remplacée par Claude Code
  };
  const hote = val("CWS_SERVEUR");
  const utilisateur = val("CWS_IDENTIFIANT");
  const motDePasse = env.CWS_MOT_DE_PASSE?.startsWith("${") ? "" : (env.CWS_MOT_DE_PASSE ?? "");
  if (!hote || !utilisateur || !motDePasse) return null;
  const p = val("CWS_PROTOCOLE").toLowerCase();
  const protocole: Protocole = p === "sftp" || p === "ftps" ? p : "ftp";
  let url: string | undefined = val("CWS_ADRESSE");
  if (url && !/^[a-z]+:\/\//i.test(url)) url = "https://" + url;
  url = url.replace(/\/+$/, "") || undefined;
  const dossier = val("CWS_DOSSIER") || "/www";
  const racine = "/" + dossier.replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
  return {
    nom: nomDepuisUrl(url ?? hote),
    protocole,
    hote,
    port: portChoisi(val("CWS_PORT")) ?? (protocole === "sftp" ? 22 : 21),
    utilisateur,
    motDePasse,
    racine,
    url,
  };
}

function portChoisi(v: string): number | undefined {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 && n < 65536 ? n : undefined;
}

/** Réglages complets : sites.json, plus le site du plugin s'il est réglé (il devient le site par défaut). */
export function chargerConfigAvecPlugin(
  chemin: string = cheminConfig(),
  env: Record<string, string | undefined> = process.env,
): Config {
  const site = siteDepuisEnv(env);
  if (!site) return chargerConfig(chemin);
  const base: Config = fs.existsSync(chemin) ? chargerConfig(chemin) : { sites: {} };
  return { ...base, defaut: site.nom, sites: { ...base.sites, [site.nom]: site } };
}
