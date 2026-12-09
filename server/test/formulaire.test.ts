import { describe, it, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { lancerFormulaire } from "../src/formulaire.ts";
import { enregistrerSite } from "../src/reglages.ts";
import type { SiteConfig } from "../src/config.ts";

const fichier = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cws-form-")), "sites.json");

function requete(url: string, opts: { methode?: string; corps?: string; host?: string } = {}) {
  const u = new URL(url);
  return new Promise<{ statut: number; texte: string }>((ok, ko) => {
    const r = http.request(
      {
        host: u.hostname,
        port: u.port,
        path: u.pathname,
        method: opts.methode ?? "GET",
        headers: {
          host: opts.host ?? u.host,
          ...(opts.corps ? { "content-type": "application/x-www-form-urlencoded" } : {}),
        },
      },
      (res) => {
        let t = "";
        res.setEncoding("utf8");
        res.on("data", (d) => (t += d));
        res.on("end", () => ok({ statut: res.statusCode!, texte: t }));
      },
    );
    r.on("error", ko);
    if (opts.corps) r.write(opts.corps);
    r.end();
  });
}

const corps = (o: Record<string, string>) => new URLSearchParams(o).toString();
const valides = {
  url: "https://www.ma-boulangerie.fr",
  hote: "ftp.cluster0.hosting.ovh.net",
  utilisateur: "boulang",
  motDePasse: "Mdp-Secret-42",
  protocole: "ftp",
  racine: "/www",
};

let ouverts: { fermer(): Promise<void> }[] = [];
afterEach(async () => {
  for (const f of ouverts) await f.fermer();
  ouverts = [];
});

async function lancer(o: Partial<Parameters<typeof lancerFormulaire>[0]> & { fichier: string }) {
  const testes: SiteConfig[] = [];
  let ouvertUrl = "";
  const f = await lancerFormulaire({
    tester: async (s) => {
      testes.push(s);
      return "3 éléments à la racine";
    },
    ouvrirNavigateur: (u) => (ouvertUrl = u),
    ...o,
  });
  ouverts.push(f);
  return { f, testes, ouvertUrl: () => ouvertUrl };
}

describe("formulaire de connexion", () => {
  it("ouvre le navigateur sur une adresse locale secrète", async () => {
    const { f, ouvertUrl } = await lancer({ fichier: fichier() });
    assert.match(f.url, /^http:\/\/127\.0\.0\.1:\d+\/[A-Za-z0-9_-]{20,}$/);
    assert.equal(ouvertUrl(), f.url);
  });

  it("affiche le formulaire avec l'aide OVH", async () => {
    const { f } = await lancer({ fichier: fichier() });
    const r = await requete(f.url);
    assert.equal(r.statut, 200);
    assert.match(r.texte, /name="motDePasse"/);
    assert.match(r.texte, /type="password"/);
    assert.match(r.texte, /FTP - SSH/);
  });

  it("refuse une mauvaise adresse et un autre nom d'hôte", async () => {
    const { f } = await lancer({ fichier: fichier() });
    assert.equal((await requete(f.url.replace(/\/[^/]+$/, "/mauvais"))).statut, 404);
    assert.equal((await requete(f.url, { host: "evil.example:80" })).statut, 403);
  });

  it("teste la connexion, enregistre le mot de passe et termine", async () => {
    const fi = fichier();
    const { f, testes } = await lancer({ fichier: fi });
    const r = await requete(f.url, { methode: "POST", corps: corps(valides) });
    assert.equal(r.statut, 200);
    assert.match(r.texte, /connecté/i);
    assert.ok(!r.texte.includes("Mdp-Secret-42"));
    assert.equal(testes.length, 1);
    assert.equal(testes[0].motDePasse, "Mdp-Secret-42");
    assert.equal(testes[0].racine, "/www");
    const json = JSON.parse(fs.readFileSync(fi, "utf8"));
    assert.equal(json.sites["ma-boulangerie"].motDePasse, "Mdp-Secret-42");
    assert.equal(json.sites["ma-boulangerie"].url, "https://www.ma-boulangerie.fr");
    const fin = await f.termine;
    assert.deepEqual(fin, { ok: true, nom: "ma-boulangerie", resume: "3 éléments à la racine" });
  });

  it("connexion refusée : message clair, rien d'enregistré, mot de passe absent de la page", async () => {
    const fi = fichier();
    const { f } = await lancer({
      fichier: fi,
      tester: async (s) => {
        throw new Error(`530 Login incorrect pour ${s.utilisateur} (${s.motDePasse})`);
      },
    });
    const r = await requete(f.url, { methode: "POST", corps: corps(valides) });
    assert.equal(r.statut, 200);
    assert.match(r.texte, /530 Login incorrect/);
    assert.match(r.texte, /name="motDePasse"/);
    assert.ok(!r.texte.includes("Mdp-Secret-42"));
    assert.ok(r.texte.includes("ftp.cluster0.hosting.ovh.net"));
    assert.equal(fs.existsSync(fi), false);
  });

  it("champ obligatoire vide : message, pas de test", async () => {
    const { f, testes } = await lancer({ fichier: fichier() });
    const r = await requete(f.url, { methode: "POST", corps: corps({ ...valides, hote: "" }) });
    assert.match(r.texte, /serveur FTP/i);
    assert.equal(testes.length, 0);
  });

  it("site existant : pré-rempli, et mot de passe vide = on garde l'ancien", async () => {
    const fi = fichier();
    await enregistrerSite(fi, { nom: "monsite", protocole: "ftp", hote: "ftp.ancien", utilisateur: "moi", racine: "/www" }, "ancien-mdp-7");
    const { f, testes } = await lancer({ fichier: fi });
    const page = await requete(f.url);
    assert.ok(page.texte.includes("ftp.ancien"));
    assert.ok(!page.texte.includes("ancien-mdp-7"));
    await requete(f.url, {
      methode: "POST",
      corps: corps({ nom: "monsite", hote: "ftp.ancien", utilisateur: "moi", motDePasse: "", protocole: "ftp", racine: "/www", url: "" }),
    });
    assert.equal(testes[0].motDePasse, "ancien-mdp-7");
    assert.equal(JSON.parse(fs.readFileSync(fi, "utf8")).sites.monsite.motDePasse, "ancien-mdp-7");
  });

  it("nouveau site sans mot de passe : demandé", async () => {
    const { f, testes } = await lancer({ fichier: fichier() });
    const r = await requete(f.url, { methode: "POST", corps: corps({ ...valides, motDePasse: "" }) });
    assert.match(r.texte, /mot de passe/i);
    assert.equal(testes.length, 0);
  });

  it("se ferme seul après le délai", async () => {
    const { f } = await lancer({ fichier: fichier(), delaiMs: 50 });
    const fin = await f.termine;
    assert.equal(fin.ok, false);
  });
});
