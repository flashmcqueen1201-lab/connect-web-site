import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { chargerConfig, dossierDonnees } from "./config.ts";
import { creerOutils, type Resultat } from "./outils.ts";
import { GestionnaireConnexions, ouvrirSelonProtocole } from "./transport/gestionnaire.ts";

// La sortie standard est réservée au protocole MCP : tout console.log part sur stderr.
console.log = console.error;
console.info = console.error;

const gestionnaire = new GestionnaireConnexions(ouvrirSelonProtocole);
const outils = creerOutils({
  config: () => chargerConfig(),
  obtenirTransport: (site) => gestionnaire.obtenir(site),
  dossierSauvegardes: path.join(dossierDonnees(), "sauvegardes"),
});

const serveur = new McpServer({ name: "connect-web-site", version: "0.1.0" });

const site = z
  .string()
  .optional()
  .describe("Nom du site (voir lister_sites). Facultatif : le site par défaut est utilisé.");
const chemin = (d: string) => z.string().describe(d);

const reponse = (r: Resultat) => ({ content: [{ type: "text" as const, text: r.texte }], isError: r.erreur ?? false });

const lecture = { readOnlyHint: true, openWorldHint: true };
const ecriture = { readOnlyHint: false, destructiveHint: false, openWorldHint: true };

serveur.registerTool(
  "lister_sites",
  {
    description: "Liste les sites web configurés (hôte, protocole, dossier racine, adresse). À appeler en premier.",
    inputSchema: {},
    annotations: { ...lecture, openWorldHint: false },
  },
  async () => reponse(await outils.lister_sites()),
);

serveur.registerTool(
  "lister_fichiers",
  {
    description:
      "Liste le contenu d'un dossier du site (nom, type, taille, date). En récursif : 500 entrées et 5 niveaux au maximum.",
    inputSchema: {
      site,
      chemin: z.string().optional().describe("Dossier relatif à la racine du site. Vide = la racine."),
      recursif: z.boolean().optional().describe("Lister aussi les sous-dossiers."),
    },
    annotations: lecture,
  },
  async (a) => reponse(await outils.lister_fichiers(a)),
);

serveur.registerTool(
  "lire_fichier",
  {
    description: "Lit un fichier texte du site (HTML, CSS, JS, PHP…), 1 Mo au maximum. Indique l'encodage détecté.",
    inputSchema: { site, chemin: chemin("Fichier relatif à la racine du site, par ex. index.html.") },
    annotations: lecture,
  },
  async (a) => reponse(await outils.lire_fichier(a)),
);

serveur.registerTool(
  "ecrire_fichier",
  {
    description:
      "Crée ou remplace un fichier texte du site avec le contenu complet donné. L'ancienne version est sauvegardée sur le PC avant. Garde l'encodage du fichier existant.",
    inputSchema: {
      site,
      chemin: chemin("Fichier relatif à la racine du site. Les dossiers manquants sont créés."),
      contenu: z.string().describe("Contenu complet du fichier."),
    },
    annotations: ecriture,
  },
  async (a) => reponse(await outils.ecrire_fichier(a)),
);

serveur.registerTool(
  "envoyer_fichier",
  {
    description:
      "Envoie un fichier du PC (image, PDF, police… binaire accepté) vers le site. Si un fichier existe déjà à cet endroit, il est sauvegardé avant.",
    inputSchema: {
      site,
      cheminLocal: z.string().describe("Chemin du fichier sur le PC."),
      chemin: chemin("Destination relative à la racine du site, avec le nom du fichier."),
    },
    annotations: ecriture,
  },
  async (a) => reponse(await outils.envoyer_fichier(a)),
);

serveur.registerTool(
  "telecharger_fichier",
  {
    description: "Copie un fichier du site vers le PC (utile pour les images et fichiers binaires).",
    inputSchema: {
      site,
      chemin: chemin("Fichier relatif à la racine du site."),
      cheminLocal: z.string().describe("Destination sur le PC."),
    },
    annotations: { ...lecture, readOnlyHint: false },
  },
  async (a) => reponse(await outils.telecharger_fichier(a)),
);

serveur.registerTool(
  "creer_dossier",
  {
    description: "Crée un dossier sur le site, avec ses dossiers parents si besoin.",
    inputSchema: { site, chemin: chemin("Dossier relatif à la racine du site.") },
    annotations: { ...ecriture, idempotentHint: true },
  },
  async (a) => reponse(await outils.creer_dossier(a)),
);

serveur.registerTool(
  "renommer",
  {
    description:
      "Renomme ou déplace un fichier ou un dossier du site. Si la destination est un fichier existant, il est sauvegardé puis remplacé.",
    inputSchema: {
      site,
      de: chemin("Chemin actuel, relatif à la racine du site."),
      vers: chemin("Nouveau chemin, relatif à la racine du site."),
    },
    annotations: { ...ecriture, destructiveHint: true },
  },
  async (a) => reponse(await outils.renommer(a)),
);

serveur.registerTool(
  "supprimer",
  {
    description:
      "Supprime un fichier du site (sauvegardé sur le PC avant) ou un dossier vide. Les dossiers non vides sont refusés.",
    inputSchema: { site, chemin: chemin("Fichier ou dossier vide, relatif à la racine du site.") },
    annotations: { ...ecriture, destructiveHint: true },
  },
  async (a) => reponse(await outils.supprimer(a)),
);

serveur.registerTool(
  "lister_sauvegardes",
  {
    description: "Liste les sauvegardes locales faites avant chaque modification, plus récentes d'abord.",
    inputSchema: { site, chemin: z.string().optional().describe("Ne montrer que les sauvegardes de ce fichier.") },
    annotations: { ...lecture, openWorldHint: false },
  },
  async (a) => reponse(await outils.lister_sauvegardes(a)),
);

serveur.registerTool(
  "restaurer",
  {
    description:
      "Remet sur le site un fichier depuis une sauvegarde (identifiant donné par lister_sauvegardes). La version actuelle est sauvegardée avant.",
    inputSchema: { site, idSauvegarde: z.string().describe("Identifiant de la sauvegarde, par ex. 2026-12-09_14-03-22-123.") },
    annotations: ecriture,
  },
  async (a) => reponse(await outils.restaurer(a)),
);

let arret = false;
async function arreter() {
  if (arret) return;
  arret = true;
  await gestionnaire.fermerTout().catch(() => undefined);
  process.exit(0);
}
process.on("SIGINT", arreter);
process.on("SIGTERM", arreter);
process.stdin.on("close", arreter);

await serveur.connect(new StdioServerTransport());
