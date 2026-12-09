import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { siteDepuisEnv, chargerConfigAvecPlugin } from "../src/reglages-plugin.ts";
import { enregistrerSite } from "../src/reglages.ts";

const env = {
  CLAUDE_PLUGIN_OPTION_ADRESSE: "www.ma-boulangerie.fr",
  CLAUDE_PLUGIN_OPTION_SERVEUR: "ftp.cluster0.hosting.ovh.net",
  CLAUDE_PLUGIN_OPTION_IDENTIFIANT: "boulang",
  CLAUDE_PLUGIN_OPTION_MOT_DE_PASSE: "mdp-du-plugin",
  CLAUDE_PLUGIN_OPTION_PROTOCOLE: "ftp",
  CLAUDE_PLUGIN_OPTION_DOSSIER: "/www",
};
const absent = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), "cws-pl-")), "sites.json");

describe("réglages du plugin (bouton Connecter)", () => {
  it("construit le site à partir des réglages", () => {
    const s = siteDepuisEnv(env)!;
    assert.equal(s.nom, "ma-boulangerie");
    assert.equal(s.hote, "ftp.cluster0.hosting.ovh.net");
    assert.equal(s.utilisateur, "boulang");
    assert.equal(s.motDePasse, "mdp-du-plugin");
    assert.equal(s.port, 21);
    assert.equal(s.racine, "/www");
    assert.equal(s.url, "https://www.ma-boulangerie.fr");
  });

  it("rien de réglé, ou valeurs non remplacées : pas de site", () => {
    assert.equal(siteDepuisEnv({}), null);
    assert.equal(siteDepuisEnv({ ...env, CLAUDE_PLUGIN_OPTION_SERVEUR: "" }), null);
    assert.equal(siteDepuisEnv({ ...env, CLAUDE_PLUGIN_OPTION_SERVEUR: "${user_config.serveur}" }), null);
    assert.equal(siteDepuisEnv({ ...env, CLAUDE_PLUGIN_OPTION_MOT_DE_PASSE: "" }), null);
  });

  it("port personnalisé facultatif", () => {
    assert.equal(siteDepuisEnv({ ...env, CLAUDE_PLUGIN_OPTION_PORT: "2121" })!.port, 2121);
    assert.equal(siteDepuisEnv({ ...env, CLAUDE_PLUGIN_OPTION_PORT: "" })!.port, 21);
    assert.equal(siteDepuisEnv({ ...env, CLAUDE_PLUGIN_OPTION_PORT: "abc" })!.port, 21);
  });

  it("sftp : port 22, protocole inconnu ramené à ftp", () => {
    assert.equal(siteDepuisEnv({ ...env, CLAUDE_PLUGIN_OPTION_PROTOCOLE: "sftp" })!.port, 22);
    assert.equal(siteDepuisEnv({ ...env, CLAUDE_PLUGIN_OPTION_PROTOCOLE: "nimporte" })!.protocole, "ftp");
  });

  it("sans fichier sites.json : le site du plugin suffit et devient le site par défaut", () => {
    const c = chargerConfigAvecPlugin(absent(), env);
    assert.equal(c.defaut, "ma-boulangerie");
    assert.equal(c.sites["ma-boulangerie"].motDePasse, "mdp-du-plugin");
  });

  it("avec un fichier : les deux sites coexistent, celui du plugin devient le site par défaut", async () => {
    const f = absent();
    await enregistrerSite(f, { nom: "autre", protocole: "ftp", hote: "h", utilisateur: "u" }, "x");
    const c = chargerConfigAvecPlugin(f, env);
    assert.deepEqual(Object.keys(c.sites).sort(), ["autre", "ma-boulangerie"]);
    assert.equal(c.defaut, "ma-boulangerie");
  });

  it("sans réglages du plugin : comportement d'avant (erreur si pas de fichier)", () => {
    assert.throws(() => chargerConfigAvecPlugin(absent(), {}), /Aucun site/);
  });
});
