import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { enregistrerSite, lireSiteSansSecret, nomDepuisUrl } from "../src/reglages.ts";
import { MOT_DE_PASSE_FICTIF } from "../src/config.ts";

const fichier = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cws-regl-")), "sous", "sites.json");
const champs = { nom: "monsite", protocole: "ftp" as const, hote: "ftp.h", utilisateur: "login", racine: "/www" };

describe("enregistrerSite", () => {
  it("enregistre le mot de passe fourni", async () => {
    const f = fichier();
    const r = await enregistrerSite(f, champs, "mdp-fourni-1");
    assert.deepEqual(r, { nouveau: true, aRemplir: false });
    const json = JSON.parse(fs.readFileSync(f, "utf8"));
    assert.equal(json.sites.monsite.motDePasse, "mdp-fourni-1");
    assert.equal(json.defaut, "monsite");
  });
  it("sans mot de passe fourni : garde l'ancien", async () => {
    const f = fichier();
    await enregistrerSite(f, champs, "ancien-mdp");
    const r = await enregistrerSite(f, { ...champs, hote: "autre" });
    assert.deepEqual(r, { nouveau: false, aRemplir: false });
    const json = JSON.parse(fs.readFileSync(f, "utf8"));
    assert.equal(json.sites.monsite.motDePasse, "ancien-mdp");
    assert.equal(json.sites.monsite.hote, "autre");
  });
  it("nouveau site sans mot de passe : valeur fictive", async () => {
    const f = fichier();
    const r = await enregistrerSite(f, champs);
    assert.equal(r.aRemplir, true);
    assert.equal(JSON.parse(fs.readFileSync(f, "utf8")).sites.monsite.motDePasse, MOT_DE_PASSE_FICTIF);
  });
  it("refuse un nom de site invalide", async () => {
    await assert.rejects(enregistrerSite(fichier(), { ...champs, nom: "mon site!" }), /nom du site/);
  });
});

describe("lireSiteSansSecret", () => {
  it("renvoie les champs sans le mot de passe, et dit s'il y en a un", async () => {
    const f = fichier();
    await enregistrerSite(f, { ...champs, url: "https://a.fr" }, "secret-xyz");
    const s = await lireSiteSansSecret(f);
    assert.equal(s?.nom, "monsite");
    assert.equal(s?.hote, "ftp.h");
    assert.equal(s?.aUnMotDePasse, true);
    assert.ok(!JSON.stringify(s).includes("secret-xyz"));
  });
  it("fichier absent : null", async () => {
    assert.equal(await lireSiteSansSecret(fichier()), null);
  });
});

describe("nomDepuisUrl", () => {
  it("tire un nom court de l'adresse", () => {
    assert.equal(nomDepuisUrl("https://www.ma-boulangerie.fr/"), "ma-boulangerie");
    assert.equal(nomDepuisUrl("monsite.com"), "monsite");
    assert.equal(nomDepuisUrl(""), "monsite");
  });
});
