import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { creerOutils } from "../src/outils.ts";
import { TransportMemoire } from "../src/transport/memoire.ts";
import type { Config, Protocole } from "../src/config.ts";
import type { Transport } from "../src/transport/types.ts";

const MDP = "motdepasse123";

function tmp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "cws-outils-"));
}

function monter(
  fichiers: Record<string, string | Buffer> = {},
  opts: { protocole?: Protocole; transport?: Transport; dossierSauvegardes?: string } = {},
) {
  const t = new TransportMemoire(fichiers);
  const config: Config = {
    sites: {
      s: {
        nom: "s",
        protocole: opts.protocole ?? "sftp",
        hote: "ftp.exemple.fr",
        port: 22,
        utilisateur: "moi",
        motDePasse: MDP,
        racine: "/www",
        url: "https://exemple.fr",
      },
    },
  };
  let appels = 0;
  const transport = opts.transport ?? t;
  const outils = creerOutils({
    config,
    obtenirTransport: async () => {
      appels++;
      return transport;
    },
    dossierSauvegardes: opts.dossierSauvegardes ?? tmp(),
  });
  return { t, outils, appels: () => appels };
}

describe("lister_sites", () => {
  it("affiche les infos utiles mais jamais le mot de passe", async () => {
    const { outils } = monter();
    const r = await outils.lister_sites();
    for (const attendu of ["s", "ftp.exemple.fr", "sftp", "/www", "https://exemple.fr"]) {
      assert.ok(r.texte.includes(attendu), attendu);
    }
    assert.ok(!r.texte.includes(MDP));
  });
});

describe("lister_fichiers", () => {
  it("liste un dossier", async () => {
    const { outils } = monter({ "/www/index.html": "<h1>", "/www/images/a.png": "x" });
    const r = await outils.lister_fichiers({});
    assert.ok(!r.erreur);
    assert.match(r.texte, /index\.html/);
    assert.match(r.texte, /images/);
  });
  it("récursif : coupe à 500 entrées", async () => {
    const f: Record<string, string> = {};
    for (let i = 0; i < 600; i++) f[`/www/d/f${i}.txt`] = "x";
    const { outils } = monter(f);
    const r = await outils.lister_fichiers({ recursif: true });
    assert.match(r.texte, /liste coupée/);
    const lignes = r.texte.split("\n").filter((l) => /f\d+\.txt/.test(l));
    assert.ok(lignes.length <= 500, String(lignes.length));
  });
  it("récursif : s'arrête à 5 niveaux", async () => {
    const { outils } = monter({ "/www/n1/n2/n3/n4/n5/n6/n7/profond.txt": "x" });
    const r = await outils.lister_fichiers({ recursif: true });
    assert.match(r.texte, /n5/);
    assert.ok(!r.texte.includes("n6"));
    assert.ok(!r.texte.includes("profond.txt"));
  });
});

describe("lire_fichier", () => {
  it("renvoie le contenu et l'encodage", async () => {
    const { outils } = monter({ "/www/index.html": "<h1>Café</h1>" });
    const r = await outils.lire_fichier({ chemin: "index.html" });
    assert.match(r.texte, /<h1>Café<\/h1>/);
    assert.match(r.texte, /utf-8/i);
  });
  it("refuse un fichier binaire", async () => {
    const { outils } = monter({ "/www/logo.png": Buffer.from([0x89, 0x50, 0, 1]) });
    const r = await outils.lire_fichier({ chemin: "logo.png" });
    assert.equal(r.erreur, true);
    assert.match(r.texte, /binaire/);
    assert.match(r.texte, /telecharger_fichier/);
  });
  it("refuse un fichier de plus de 1 Mo", async () => {
    const { outils } = monter({ "/www/gros.txt": "a".repeat(1_048_577) });
    const r = await outils.lire_fichier({ chemin: "gros.txt" });
    assert.equal(r.erreur, true);
    assert.match(r.texte, /1 Mo/);
  });
  it("refuse un dossier", async () => {
    const { outils } = monter({ "/www/d/f.txt": "x" });
    const r = await outils.lire_fichier({ chemin: "d" });
    assert.equal(r.erreur, true);
    assert.match(r.texte, /dossier/);
  });
});

describe("ecrire_fichier", () => {
  it("garde l'encodage Latin-1 et sauvegarde l'ancien contenu", async () => {
    const ancien = Buffer.from([0x63, 0x61, 0x66, 0xe9]); // « café » Latin-1
    const { t, outils } = monter({ "/www/vieux.html": ancien });
    const r = await outils.ecrire_fichier({ chemin: "vieux.html", contenu: "thé" });
    assert.ok(!r.erreur, r.texte);
    assert.deepEqual(await t.lire("/www/vieux.html"), Buffer.from([0x74, 0x68, 0xe9]));
    const s = await outils.lister_sauvegardes({ chemin: "vieux.html" });
    assert.match(s.texte, /ecrire/);
  });
  it("windows-1252 : € œ — restent en windows-1252", async () => {
    const { t, outils } = monter({ "/www/vieux.html": Buffer.from([0xe9]) });
    const r = await outils.ecrire_fichier({ chemin: "vieux.html", contenu: "é 5 € — cœur" });
    assert.ok(!r.erreur, r.texte);
    assert.deepEqual(await t.lire("/www/vieux.html"), Buffer.from([0xe9, 0x20, 0x35, 0x20, 0x80, 0x20, 0x97, 0x20, 0x63, 0x9c, 0x75, 0x72]));
    assert.ok(!/UTF-8/.test(r.texte));
  });
  it("windows-1252 + caractère impossible dans un .html : entité numérique, fichier non converti", async () => {
    const { t, outils } = monter({ "/www/vieux.html": Buffer.from([0xe9]) });
    const r = await outils.ecrire_fichier({ chemin: "vieux.html", contenu: "é → 😀" });
    assert.ok(!r.erreur, r.texte);
    assert.deepEqual(await t.lire("/www/vieux.html"), Buffer.from([0xe9, 0x20, ...Buffer.from("&#8594; &#128512;")]));
  });
  it("windows-1252 + caractère impossible hors HTML : passe en UTF-8 et le dit", async () => {
    const { t, outils } = monter({ "/www/vieux.txt": Buffer.from([0xe9]) });
    const r = await outils.ecrire_fichier({ chemin: "vieux.txt", contenu: "é →" });
    assert.ok(!r.erreur, r.texte);
    assert.equal((await t.lire("/www/vieux.txt")).toString("utf8"), "é →");
    assert.match(r.texte, /UTF-8/);
  });
  it("nouveau fichier : UTF-8, dossiers créés, pas de sauvegarde", async () => {
    const { t, outils } = monter();
    const r = await outils.ecrire_fichier({ chemin: "pages/nouveau/p.html", contenu: "é" });
    assert.ok(!r.erreur, r.texte);
    assert.deepEqual(await t.lire("/www/pages/nouveau/p.html"), Buffer.from("é", "utf8"));
    assert.match(r.texte, /https:\/\/exemple\.fr\/pages\/nouveau\/p\.html/);
    assert.match(r.texte, /\/connect-web-site:restaurer/);
    const s = await outils.lister_sauvegardes({});
    assert.match(s.texte, /aucune/i);
  });
  it("si la sauvegarde échoue, rien n'est écrit", async () => {
    const pasUnDossier = path.join(tmp(), "fichier");
    fs.writeFileSync(pasUnDossier, "x");
    const { t, outils } = monter({ "/www/a.html": "ancien" }, { dossierSauvegardes: pasUnDossier });
    const r = await outils.ecrire_fichier({ chemin: "a.html", contenu: "nouveau" });
    assert.equal(r.erreur, true);
    assert.equal((await t.lire("/www/a.html")).toString(), "ancien");
  });
});

describe("envoyer et télécharger", () => {
  it("envoie un binaire à l'octet près et sauvegarde l'ancien", async () => {
    const dir = tmp();
    const local = path.join(dir, "logo.png");
    const octets = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 255]);
    fs.writeFileSync(local, octets);
    const { t, outils } = monter({ "/www/img/logo.png": "ancien" });
    const r = await outils.envoyer_fichier({ cheminLocal: local, chemin: "img/logo.png" });
    assert.ok(!r.erreur, r.texte);
    assert.deepEqual(await t.lire("/www/img/logo.png"), octets);
    assert.match((await outils.lister_sauvegardes({ chemin: "img/logo.png" })).texte, /envoyer/);
  });
  it("fichier local absent : erreur", async () => {
    const { outils } = monter();
    const r = await outils.envoyer_fichier({ cheminLocal: path.join(tmp(), "rien.png"), chemin: "x.png" });
    assert.equal(r.erreur, true);
  });
  it("télécharge vers le PC en créant le dossier", async () => {
    const octets = Buffer.from([1, 0, 2]);
    const { outils } = monter({ "/www/f.bin": octets });
    const local = path.join(tmp(), "sous", "dossier", "f.bin");
    const r = await outils.telecharger_fichier({ chemin: "f.bin", cheminLocal: local });
    assert.ok(!r.erreur, r.texte);
    assert.deepEqual(fs.readFileSync(local), octets);
  });
});

describe("creer_dossier et renommer", () => {
  it("crée les niveaux imbriqués", async () => {
    const { t, outils } = monter();
    await outils.creer_dossier({ chemin: "a/b/c" });
    assert.equal((await t.stat("/www/a/b/c"))?.type, "dossier");
  });
  it("renommer vers une cible existante : cible sauvegardée puis remplacée", async () => {
    const { t, outils } = monter({ "/www/a.html": "A", "/www/b.html": "B" });
    const r = await outils.renommer({ de: "a.html", vers: "b.html" });
    assert.ok(!r.erreur, r.texte);
    assert.equal(await t.stat("/www/a.html"), null);
    assert.equal((await t.lire("/www/b.html")).toString(), "A");
    assert.match((await outils.lister_sauvegardes({ chemin: "b.html" })).texte, /renommer/);
  });
});

describe("supprimer", () => {
  it("fichier : sauvegardé puis supprimé", async () => {
    const { t, outils } = monter({ "/www/a.html": "A" });
    const r = await outils.supprimer({ chemin: "a.html" });
    assert.ok(!r.erreur, r.texte);
    assert.equal(await t.stat("/www/a.html"), null);
    assert.match((await outils.lister_sauvegardes({ chemin: "a.html" })).texte, /supprimer/);
  });
  it("dossier vide : supprimé", async () => {
    const { t, outils } = monter();
    await t.creerDossier("/www/vide");
    const r = await outils.supprimer({ chemin: "vide" });
    assert.ok(!r.erreur, r.texte);
    assert.equal(await t.stat("/www/vide"), null);
  });
  it("dossier non vide : refusé", async () => {
    const { t, outils } = monter({ "/www/d/f.txt": "x" });
    const r = await outils.supprimer({ chemin: "d" });
    assert.equal(r.erreur, true);
    assert.match(r.texte, /pas vide/);
    assert.ok(await t.stat("/www/d/f.txt"));
  });
  it("chemin inexistant : erreur, aucune sauvegarde", async () => {
    const { outils } = monter();
    const r = await outils.supprimer({ chemin: "rien.html" });
    assert.equal(r.erreur, true);
    assert.match((await outils.lister_sauvegardes({})).texte, /aucune/i);
  });
  it("refuse de supprimer la racine du site", async () => {
    const { outils } = monter();
    const r = await outils.supprimer({ chemin: "." });
    assert.equal(r.erreur, true);
  });
});

describe("restaurer", () => {
  it("remet l'ancien contenu et sauvegarde l'état actuel", async () => {
    const { t, outils } = monter({ "/www/a.html": "v1" });
    await outils.ecrire_fichier({ chemin: "a.html", contenu: "v2" });
    const liste = await outils.lister_sauvegardes({ chemin: "a.html" });
    const id = liste.texte.match(/\d{4}-\d{2}-\d{2}_[\d-]+/)![0];
    const r = await outils.restaurer({ idSauvegarde: id });
    assert.ok(!r.erreur, r.texte);
    assert.equal((await t.lire("/www/a.html")).toString(), "v1");
    assert.match((await outils.lister_sauvegardes({ chemin: "a.html" })).texte, /restaurer/);
  });
  it("fichier supprimé entre-temps : recréé", async () => {
    const { t, outils } = monter({ "/www/a.html": "v1" });
    await outils.supprimer({ chemin: "a.html" });
    const id = (await outils.lister_sauvegardes({})).texte.match(/\d{4}-\d{2}-\d{2}_[\d-]+/)![0];
    const r = await outils.restaurer({ idSauvegarde: id });
    assert.ok(!r.erreur, r.texte);
    assert.equal((await t.lire("/www/a.html")).toString(), "v1");
  });
});

describe("sécurité", () => {
  it("chemin qui sort de la racine : refusé sans appeler le serveur", async () => {
    const { outils, appels } = monter();
    const r = await outils.lire_fichier({ chemin: "../x" });
    assert.equal(r.erreur, true);
    assert.equal(appels(), 0);
  });
  it("le mot de passe est masqué dans les erreurs", async () => {
    const traitre = new TransportMemoire();
    traitre.lister = async () => {
      throw new Error(`login failed for user moi with password ${MDP}`);
    };
    const { outils } = monter({}, { transport: traitre });
    const r = await outils.lister_fichiers({});
    assert.equal(r.erreur, true);
    assert.ok(r.texte.includes("***"));
    assert.ok(!r.texte.includes(MDP));
  });
  it("FTP non chiffré : avertissement au premier résultat seulement", async () => {
    const { outils } = monter({ "/www/a": "x" }, { protocole: "ftp" });
    assert.match((await outils.lister_fichiers({})).texte, /en clair/);
    assert.ok(!(await outils.lister_fichiers({})).texte.includes("en clair"));
  });
  it("site inconnu : erreur claire", async () => {
    const { outils } = monter();
    const r = await outils.lister_fichiers({ site: "autre" });
    assert.equal(r.erreur, true);
    assert.match(r.texte, /autre/);
  });
});

describe("configurer_site (correctif de relecture)", async () => {
  const { chargerConfig } = await import("../src/config.ts");
  function ctxFichier() {
    const f = path.join(tmp(), "sites.json");
    const outils = creerOutils({
      config: () => chargerConfig(f),
      cheminConfig: f,
      obtenirTransport: async () => new TransportMemoire(),
      dossierSauvegardes: tmp(),
    });
    return { f, outils };
  }
  const champs = { nom: "monsite", protocole: "ftp" as const, hote: "ftp.cluster0.hosting.ovh.net", utilisateur: "login", racine: "/www", url: "https://monsite.fr" };

  it("crée le fichier avec le mot de passe à remplir et le site par défaut", async () => {
    const { f, outils } = ctxFichier();
    const r = await outils.configurer_site(champs);
    assert.ok(!r.erreur, r.texte);
    const json = JSON.parse(fs.readFileSync(f, "utf8"));
    assert.equal(json.sites.monsite.motDePasse, "À REMPLIR PAR VOUS");
    assert.equal(json.sites.monsite.hote, "ftp.cluster0.hosting.ovh.net");
    assert.equal(json.defaut, "monsite");
    assert.ok(r.texte.includes(f));
  });

  it("met à jour un site sans toucher au mot de passe ni aux autres sites, et ne l'affiche jamais", async () => {
    const { f, outils } = ctxFichier();
    fs.writeFileSync(
      f,
      JSON.stringify({
        defaut: "monsite",
        sites: {
          monsite: { protocole: "ftp", hote: "ancien", utilisateur: "login", motDePasse: "vrai-mdp-456" },
          autre: { protocole: "sftp", hote: "h2", utilisateur: "u2", motDePasse: "autre-mdp-789" },
        },
      }),
    );
    const r = await outils.configurer_site({ ...champs, protocole: "ftps" });
    assert.ok(!r.erreur, r.texte);
    const json = JSON.parse(fs.readFileSync(f, "utf8"));
    assert.equal(json.sites.monsite.motDePasse, "vrai-mdp-456");
    assert.equal(json.sites.monsite.protocole, "ftps");
    assert.equal(json.sites.autre.motDePasse, "autre-mdp-789");
    assert.ok(!r.texte.includes("vrai-mdp-456") && !r.texte.includes("autre-mdp-789"));
  });

  it("fichier existant illisible : erreur sans son contenu, fichier intact", async () => {
    const { f, outils } = ctxFichier();
    fs.writeFileSync(f, '{"sites": {"a": {"motDePasse": secretXYZ}}}');
    const r = await outils.configurer_site(champs);
    assert.equal(r.erreur, true);
    assert.ok(!r.texte.includes("secretXYZ"));
    assert.match(fs.readFileSync(f, "utf8"), /secretXYZ/);
  });

  it("lister_sites signale un mot de passe encore à remplir", async () => {
    const { outils } = ctxFichier();
    await outils.configurer_site(champs);
    assert.match((await outils.lister_sites()).texte, /mot de passe à remplir/);
  });
});

describe("échec après sauvegarde (correctif de relecture)", () => {
  it("renommer échoue après avoir retiré la cible : l'erreur donne la sauvegarde", async () => {
    const t = new TransportMemoire({ "/www/a.html": "A", "/www/b.html": "B" });
    t.renommer = async () => {
      throw new Error("550 Permission denied");
    };
    const { outils } = monter({}, { transport: t });
    const r = await outils.renommer({ de: "a.html", vers: "b.html" });
    assert.equal(r.erreur, true);
    assert.match(r.texte, /b\.html/);
    assert.match(r.texte, /\d{4}-\d{2}-\d{2}_[\d-]+/);
    assert.match(r.texte, /\/connect-web-site:restaurer/);
  });
  it("écriture qui échoue après sauvegarde : l'erreur donne la sauvegarde", async () => {
    const t = new TransportMemoire({ "/www/a.html": "A" });
    t.ecrire = async () => {
      throw new Error("452 quota dépassé");
    };
    const { outils } = monter({}, { transport: t });
    const r = await outils.ecrire_fichier({ chemin: "a.html", contenu: "x" });
    assert.equal(r.erreur, true);
    assert.match(r.texte, /452 quota/);
    assert.match(r.texte, /\d{4}-\d{2}-\d{2}_[\d-]+/);
    assert.match(r.texte, /\/connect-web-site:restaurer/);
  });
});
