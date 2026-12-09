import fs from "node:fs/promises";
import path from "node:path";
import { resoudreSite, cheminConfig as cheminConfigParDefaut, MOT_DE_PASSE_FICTIF, type Config, type Protocole, type SiteConfig } from "./config.ts";
import { resoudreChemin, cheminRelatif } from "./chemins.ts";
import { masquer } from "./secrets.ts";
import { decoder, encoder, encodable, versEntites, estBinaire, TAILLE_MAX_LECTURE, type Encodage } from "./encodage.ts";
import { Sauvegardes, type Action } from "./sauvegardes.ts";
import type { Entree, Transport } from "./transport/types.ts";

export interface Contexte {
  /** La configuration, ou une fonction qui la relit (le serveur la relit à chaque appel). */
  config: Config | (() => Config);
  obtenirTransport(site: SiteConfig): Promise<Transport>;
  dossierSauvegardes: string;
  /** Fichier de réglages modifié par configurer_site (par défaut : cheminConfig()). */
  cheminConfig?: string;
}

export type Resultat = { texte: string; erreur?: boolean };

const MAX_ENTREES = 500;
const MAX_NIVEAUX = 5;
const RAPPEL_RESTAURER = "Pour annuler : /connect-web-site:restaurer.";

function taille(n: number): string {
  if (n < 1024) return `${n} o`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} Ko`;
  return `${(n / 1024 / 1024).toFixed(1)} Mo`;
}

function ligneEntree(chemin: string, e: Entree): string {
  return e.type === "dossier"
    ? `📁 ${chemin}/`
    : `📄 ${chemin}  (${taille(e.taille)}${e.date ? ", " + e.date.slice(0, 16).replace("T", " ") : ""})`;
}

export function creerOutils(ctx: Contexte) {
  const avertis = new Set<string>();

  const lireConfig = () => (typeof ctx.config === "function" ? ctx.config() : ctx.config);

  /** Exécute une opération sur un site, avec gestion uniforme des erreurs et du masquage. */
  async function surSite(
    nomSite: string | undefined,
    fn: (o: {
      site: SiteConfig;
      t: () => Promise<Transport>;
      abs: (c: string) => string;
      rel: (a: string) => string;
      sauvegardes: Sauvegardes;
    }) => Promise<string>,
  ): Promise<Resultat> {
    let site: SiteConfig | undefined;
    try {
      site = resoudreSite(lireConfig(), nomSite);
      const s = site;
      let transport: Transport | undefined;
      const texte = await fn({
        site: s,
        t: async () => (transport ??= await ctx.obtenirTransport(s)),
        abs: (c) => resoudreChemin(s.racine, c),
        rel: (a) => cheminRelatif(s.racine, a),
        sauvegardes: new Sauvegardes(ctx.dossierSauvegardes, s.nom),
      });
      let note = "";
      if (s.protocole === "ftp" && !avertis.has(s.nom)) {
        avertis.add(s.nom);
        note =
          "\n\nNote : ce site utilise FTP non chiffré, le mot de passe circule en clair. " +
          "Si votre hébergeur le permet, passez \"protocole\" à \"ftps\" ou \"sftp\" dans sites.json.";
      }
      return { texte: texte + note };
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return { texte: masquer(`Erreur : ${msg}`, [site?.motDePasse, site?.cleePrivee]), erreur: true };
    }
  }

  async function sauvegarderSiFichier(
    t: Transport,
    sauvegardes: Sauvegardes,
    abs: string,
    rel: string,
    action: Action,
  ): Promise<{ existant: Entree | null; ancien?: Buffer; id?: string }> {
    const existant = await t.stat(abs);
    if (!existant) return { existant };
    if (existant.type === "dossier") throw new Error(`"${rel}" est un dossier, pas un fichier.`);
    const ancien = await t.lire(abs);
    const { id } = await sauvegardes.sauvegarder(rel, ancien, action);
    return { existant, ancien, id };
  }

  /** Si l'opération échoue après une sauvegarde, l'erreur dit où retrouver l'ancien fichier. */
  async function apresSauvegarde<T>(id: string | undefined, rel: string, op: () => Promise<T>): Promise<T> {
    try {
      return await op();
    } catch (e) {
      if (!id) throw e;
      const msg = e instanceof Error ? e.message : String(e);
      throw new Error(
        `${msg}
L'ancienne version de "${rel}" a été sauvegardée avant l'échec (sauvegarde ${id}) ; elle peut avoir été modifiée ou retirée du site. ${RAPPEL_RESTAURER}`,
      );
    }
  }

  function lienPage(site: SiteConfig, rel: string): string {
    return site.url ? `\nVoir : ${site.url}/${rel.split("/").map(encodeURIComponent).join("/")}` : "";
  }

  return {
    async lister_sites(): Promise<Resultat> {
      try {
        const config = lireConfig();
        const noms = Object.keys(config.sites);
        if (noms.length === 0) return { texte: "Aucun site configuré. Lancez /connect-web-site:configurer.", erreur: true };
        const lignes = noms.map((n) => {
          const s = config.sites[n];
          const defaut = config.defaut === n || (!config.defaut && noms.length === 1) ? " (par défaut)" : "";
          const aRemplir = s.motDePasse === MOT_DE_PASSE_FICTIF || (!s.motDePasse && !s.cleePrivee) ? " — mot de passe à remplir dans sites.json" : "";
          return `- ${n}${defaut} : ${s.protocole}://${s.hote}:${s.port}, dossier ${s.racine}${s.url ? ", " + s.url : ""}${aRemplir}`;
        });
        return { texte: `Sites configurés :\n${lignes.join("\n")}` };
      } catch (e) {
        return { texte: `Erreur : ${(e as Error).message}`, erreur: true };
      }
    },

    async configurer_site(a: {
      nom: string;
      protocole: Protocole;
      hote: string;
      port?: number;
      utilisateur: string;
      racine?: string;
      url?: string;
      parDefaut?: boolean;
    }): Promise<Resultat> {
      const fichier = ctx.cheminConfig ?? cheminConfigParDefaut();
      try {
        if (!/^[\w.-]+$/.test(a.nom)) throw new Error("Le nom du site ne doit contenir que des lettres, chiffres, tirets, points ou soulignés.");
        let donnees: { defaut?: string; sites: Record<string, Record<string, unknown>> } = { sites: {} };
        let brut: string | undefined;
        try {
          brut = await fs.readFile(fichier, "utf8");
        } catch {
          /* fichier absent : on le crée */
        }
        if (brut !== undefined) {
          try {
            donnees = JSON.parse(brut.replace(/^\uFEFF/, ""));
          } catch {
            // Jamais le contenu du fichier dans la réponse : il contient des mots de passe.
            throw new Error(`Le fichier ${fichier} existe mais n'est pas du JSON valide ; il n'a pas été modifié. Ouvrez-le pour le corriger (guillemets, virgules, accolades).`);
          }
          if (typeof donnees !== "object" || donnees === null || typeof donnees.sites !== "object" || donnees.sites === null)
            throw new Error(`Le fichier ${fichier} n'a pas d'objet "sites" ; il n'a pas été modifié.`);
        }
        const existant = donnees.sites[a.nom] ?? {};
        const site: Record<string, unknown> = { ...existant, protocole: a.protocole, hote: a.hote, utilisateur: a.utilisateur };
        if (a.port !== undefined) site.port = a.port;
        else delete site.port;
        if (a.racine !== undefined) site.racine = a.racine;
        if (a.url !== undefined) site.url = a.url;
        if (site.motDePasse === undefined && site.cleePrivee === undefined) site.motDePasse = MOT_DE_PASSE_FICTIF;
        donnees.sites[a.nom] = site;
        if (a.parDefaut || !donnees.defaut) donnees.defaut = a.nom;
        await fs.mkdir(path.dirname(fichier), { recursive: true });
        await fs.writeFile(fichier, JSON.stringify(donnees, null, 2) + "\n", "utf8");
        const aRemplir = site.motDePasse === MOT_DE_PASSE_FICTIF;
        return {
          texte:
            `Site "${a.nom}" ${Object.keys(existant).length ? "mis à jour" : "ajouté"} dans ${fichier}.` +
            (aRemplir
              ? `\nÉtape suivante : l'utilisateur ouvre ce fichier lui-même et remplace "${MOT_DE_PASSE_FICTIF}" par son mot de passe FTP. Ne lis pas ce fichier.`
              : "\nLe mot de passe déjà enregistré a été conservé."),
        };
      } catch (e) {
        return { texte: `Erreur : ${(e as Error).message}`, erreur: true };
      }
    },

    lister_fichiers(a: { site?: string; chemin?: string; recursif?: boolean }) {
      return surSite(a.site, async ({ t, abs, rel }) => {
        const depart = abs(a.chemin ?? "");
        const tr = await t();
        const lignes: string[] = [];
        let coupe = false;
        const parcourir = async (dossier: string, niveau: number) => {
          for (const e of await tr.lister(dossier)) {
            if (lignes.length >= MAX_ENTREES) {
              coupe = true;
              return;
            }
            const c = path.posix.join(dossier, e.nom);
            lignes.push(ligneEntree(rel(c), e));
            if (a.recursif && e.type === "dossier" && niveau < MAX_NIVEAUX) await parcourir(c, niveau + 1);
          }
        };
        await parcourir(depart, 1);
        const titre = `Contenu de ${rel(depart) === "." ? "la racine du site" : rel(depart)} :`;
        const fin = coupe ? `\n… liste coupée à ${MAX_ENTREES} entrées. Listez un sous-dossier pour voir la suite.` : "";
        return lignes.length ? `${titre}\n${lignes.join("\n")}${fin}` : `${titre}\n(dossier vide)`;
      });
    },

    lire_fichier(a: { site?: string; chemin: string }) {
      return surSite(a.site, async ({ t, abs, rel }) => {
        const c = abs(a.chemin);
        const tr = await t();
        const e = await tr.stat(c);
        if (!e) throw new Error(`"${rel(c)}" n'existe pas sur le site.`);
        if (e.type === "dossier") throw new Error(`"${rel(c)}" est un dossier : utilisez lister_fichiers.`);
        if (e.taille > TAILLE_MAX_LECTURE) throw new Error(`"${rel(c)}" fait ${taille(e.taille)}, au-delà de la limite de lecture de 1 Mo.`);
        const buf = await tr.lire(c);
        if (buf.length > TAILLE_MAX_LECTURE) throw new Error(`"${rel(c)}" dépasse la limite de lecture de 1 Mo.`);
        if (estBinaire(buf))
          throw new Error(`"${rel(c)}" est un fichier binaire (image, PDF…) : utilisez telecharger_fichier pour le copier sur le PC.`);
        const { texte, encodage } = decoder(buf);
        return `Fichier ${rel(c)} (encodage ${encodage}, ${taille(buf.length)}) :\n${texte}`;
      });
    },

    ecrire_fichier(a: { site?: string; chemin: string; contenu: string }) {
      return surSite(a.site, async ({ site, t, abs, rel, sauvegardes }) => {
        const c = abs(a.chemin);
        if (rel(c) === ".") throw new Error("Indiquez un nom de fichier.");
        const tr = await t();
        const { ancien, id } = await sauvegarderSiFichier(tr, sauvegardes, c, rel(c), "ecrire");
        let encodage: Encodage = ancien ? decoder(ancien).encodage : "utf-8";
        let contenu = a.contenu;
        let noteEncodage = "";
        if (!encodable(contenu, encodage)) {
          if (/\.(html?|php)$/i.test(c)) {
            // Page web en Latin-1 : on garde l'encodage et on écrit les caractères manquants en entités HTML.
            contenu = versEntites(contenu);
            noteEncodage = "\nNote : certains caractères absents de l'encodage du fichier (windows-1252) ont été écrits en entités HTML (&#…;), ils s'afficheront normalement.";
          } else {
            encodage = "utf-8";
            noteEncodage = "\nAttention : le fichier était en windows-1252 (Latin-1) mais le nouveau texte contient des caractères impossibles dans cet encodage ; il a été enregistré en UTF-8.";
          }
        }
        await apresSauvegarde(id, rel(c), () => tr.ecrire(c, encoder(contenu, encodage)));
        const action = ancien ? `modifié (ancienne version sauvegardée : ${id})` : "créé";
        return `Fichier ${rel(c)} ${action}.${noteEncodage}${lienPage(site, rel(c))}\n${RAPPEL_RESTAURER}`;
      });
    },

    envoyer_fichier(a: { site?: string; cheminLocal: string; chemin: string }) {
      return surSite(a.site, async ({ site, t, abs, rel, sauvegardes }) => {
        const c = abs(a.chemin);
        if (rel(c) === ".") throw new Error("Indiquez le nom du fichier de destination.");
        let st;
        try {
          st = await fs.stat(a.cheminLocal);
        } catch {
          throw new Error(`Le fichier local "${a.cheminLocal}" est introuvable.`);
        }
        if (!st.isFile()) throw new Error(`"${a.cheminLocal}" n'est pas un fichier.`);
        const tr = await t();
        const { ancien, id } = await sauvegarderSiFichier(tr, sauvegardes, c, rel(c), "envoyer");
        await apresSauvegarde(id, rel(c), () => tr.envoyerFichier(a.cheminLocal, c));
        const action = ancien ? `remplacé (ancienne version sauvegardée : ${id})` : "envoyé";
        return `Fichier ${rel(c)} ${action} (${taille(st.size)}).${lienPage(site, rel(c))}\n${RAPPEL_RESTAURER}`;
      });
    },

    telecharger_fichier(a: { site?: string; chemin: string; cheminLocal: string }) {
      return surSite(a.site, async ({ t, abs, rel }) => {
        const c = abs(a.chemin);
        const tr = await t();
        const e = await tr.stat(c);
        if (!e) throw new Error(`"${rel(c)}" n'existe pas sur le site.`);
        if (e.type === "dossier") throw new Error(`"${rel(c)}" est un dossier.`);
        await fs.mkdir(path.dirname(a.cheminLocal), { recursive: true });
        await tr.telechargerFichier(c, a.cheminLocal);
        return `Fichier ${rel(c)} copié vers ${a.cheminLocal}.`;
      });
    },

    creer_dossier(a: { site?: string; chemin: string }) {
      return surSite(a.site, async ({ t, abs, rel }) => {
        const c = abs(a.chemin);
        const tr = await t();
        const e = await tr.stat(c);
        if (e?.type === "fichier") throw new Error(`"${rel(c)}" existe déjà et c'est un fichier.`);
        await tr.creerDossier(c);
        return e ? `Le dossier ${rel(c)} existait déjà.` : `Dossier ${rel(c)} créé.`;
      });
    },

    renommer(a: { site?: string; de: string; vers: string }) {
      return surSite(a.site, async ({ t, abs, rel, sauvegardes }) => {
        const de = abs(a.de);
        const vers = abs(a.vers);
        if (rel(de) === "." || rel(vers) === ".") throw new Error("Impossible de renommer la racine du site.");
        if (de === vers) return "Source et destination identiques : rien à faire.";
        const tr = await t();
        const src = await tr.stat(de);
        if (!src) throw new Error(`"${rel(de)}" n'existe pas sur le site.`);
        const cible = await tr.stat(vers);
        let note = "";
        let idCible: string | undefined;
        if (cible) {
          if (cible.type === "dossier") throw new Error(`"${rel(vers)}" existe déjà et c'est un dossier.`);
          const { id } = await sauvegarderSiFichier(tr, sauvegardes, vers, rel(vers), "renommer");
          idCible = id;
          await apresSauvegarde(idCible, rel(vers), () => tr.supprimerFichier(vers));
          note = ` L'ancien "${rel(vers)}" a été remplacé (sauvegarde : ${id}).`;
        }
        await apresSauvegarde(idCible, rel(vers), () => tr.renommer(de, vers));
        return `"${rel(de)}" renommé en "${rel(vers)}".${note}${cible ? "\n" + RAPPEL_RESTAURER : ""}`;
      });
    },

    supprimer(a: { site?: string; chemin: string }) {
      return surSite(a.site, async ({ t, abs, rel, sauvegardes }) => {
        const c = abs(a.chemin);
        if (rel(c) === ".") throw new Error("Impossible de supprimer la racine du site.");
        const tr = await t();
        const e = await tr.stat(c);
        if (!e) throw new Error(`"${rel(c)}" n'existe pas sur le site.`);
        if (e.type === "dossier") {
          if ((await tr.lister(c)).length > 0)
            throw new Error(`Le dossier "${rel(c)}" n'est pas vide : supprimez d'abord ses fichiers un par un (chacun sera sauvegardé).`);
          await tr.supprimerDossier(c);
          return `Dossier vide ${rel(c)} supprimé.`;
        }
        const { id } = await sauvegarderSiFichier(tr, sauvegardes, c, rel(c), "supprimer");
        await tr.supprimerFichier(c);
        return `Fichier ${rel(c)} supprimé (sauvegarde : ${id}).\n${RAPPEL_RESTAURER}`;
      });
    },

    lister_sauvegardes(a: { site?: string; chemin?: string }) {
      return surSite(a.site, async ({ abs, rel, sauvegardes, site }) => {
        const filtre = a.chemin !== undefined ? rel(abs(a.chemin)) : undefined;
        const liste = await sauvegardes.lister(filtre);
        if (!liste.length) return `Aucune sauvegarde${filtre ? ` pour ${filtre}` : ""} sur le site ${site.nom}.`;
        return (
          `Sauvegardes (plus récentes d'abord) :\n` +
          liste.map((e) => `- ${e.id} : ${e.chemin} (avant « ${e.action} », ${taille(e.taille)})`).join("\n")
        );
      });
    },

    restaurer(a: { site?: string; idSauvegarde: string }) {
      return surSite(a.site, async ({ site, t, abs, sauvegardes }) => {
        const { entree, contenu } = await sauvegardes.lire(a.idSauvegarde);
        const c = abs(entree.chemin);
        const tr = await t();
        const { ancien, id } = await sauvegarderSiFichier(tr, sauvegardes, c, entree.chemin, "restaurer");
        await apresSauvegarde(id, entree.chemin, () => tr.ecrire(c, contenu));
        const note = ancien ? ` La version actuelle a d'abord été sauvegardée (${id}).` : "";
        return `Fichier ${entree.chemin} restauré depuis la sauvegarde ${entree.id}.${note}${lienPage(site, entree.chemin)}`;
      });
    },
  };
}

export type Outils = ReturnType<typeof creerOutils>;
