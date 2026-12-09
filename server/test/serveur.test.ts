import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { demarrerFtp } from "./aide-ftp.ts";

const DIST = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "dist", "index.mjs");

const OUTILS = [
  "lister_sites",
  "configurer_site",
  "connecter_site",
  "lister_fichiers",
  "lire_fichier",
  "ecrire_fichier",
  "envoyer_fichier",
  "telecharger_fichier",
  "creer_dossier",
  "renommer",
  "supprimer",
  "lister_sauvegardes",
  "restaurer",
];

async function connecter(cheminConfig: string, extra: Record<string, string> = {}) {
  const client = new Client({ name: "test", version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [DIST],
      env: { ...(process.env as Record<string, string>), CONNECT_WEB_SITE_CONFIG: cheminConfig, CONNECT_WEB_SITE_SANS_NAVIGATEUR: "1", ...extra },
    }),
  );
  return client;
}

const texte = (r: any) => r.content.map((c: any) => c.text).join("\n");

describe("serveur MCP empaqueté", () => {
  let srv: Awaited<ReturnType<typeof demarrerFtp>>;
  let client: Client;
  let cfgDir: string;

  before(async () => {
    srv = await demarrerFtp();
    cfgDir = fs.mkdtempSync(path.join(os.tmpdir(), "cws-srv-"));
    fs.writeFileSync(
      path.join(cfgDir, "sites.json"),
      JSON.stringify({ sites: { local: { ...srv.site, nom: undefined, url: "https://exemple.fr" } } }),
    );
    client = await connecter(path.join(cfgDir, "sites.json"));
  });
  after(async () => {
    await client?.close();
    await srv?.arreter();
  });

  it("expose exactement les 13 outils, décrits en français", async () => {
    const { tools } = await client.listTools();
    assert.deepEqual(tools.map((t) => t.name).sort(), [...OUTILS].sort());
    for (const t of tools) assert.ok((t.description ?? "").length > 20, t.name);
  });

  it("lister_sites : nom du site, jamais le mot de passe", async () => {
    const r = await client.callTool({ name: "lister_sites", arguments: {} });
    assert.match(texte(r), /local/);
    assert.ok(!texte(r).includes(srv.site.motDePasse!));
  });

  it("écrit puis relit un fichier sur le serveur FTP, avec sauvegarde", async () => {
    let r = await client.callTool({ name: "ecrire_fichier", arguments: { chemin: "index.html", contenu: "v1" } });
    assert.ok(!r.isError, texte(r));
    r = await client.callTool({ name: "ecrire_fichier", arguments: { chemin: "index.html", contenu: "v2" } });
    assert.ok(!r.isError, texte(r));
    assert.equal(fs.readFileSync(path.join(srv.dossier, "www", "index.html"), "utf8"), "v2");
    r = await client.callTool({ name: "lire_fichier", arguments: { chemin: "index.html" } });
    assert.match(texte(r), /v2/);
    assert.ok(fs.existsSync(path.join(cfgDir, "sauvegardes", "local", "journal.jsonl")));
  });

  it("une erreur d'outil est signalée comme erreur", async () => {
    const r = await client.callTool({ name: "lire_fichier", arguments: { chemin: "../x" } });
    assert.equal(r.isError, true);
  });

  it("fonctionne seul, copié dans un dossier sans node_modules", async () => {
    const seul = fs.mkdtempSync(path.join(os.tmpdir(), "cws-seul-"));
    fs.copyFileSync(DIST, path.join(seul, "index.mjs"));
    const c = new Client({ name: "test", version: "0" });
    await c.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [path.join(seul, "index.mjs")],
        cwd: seul,
        env: { ...(process.env as Record<string, string>), CONNECT_WEB_SITE_CONFIG: path.join(cfgDir, "sites.json") },
      }),
    );
    try {
      assert.equal((await c.listTools()).tools.length, 13);
    } finally {
      await c.close();
    }
  });

  it("connecter_site : formulaire rempli → site enregistré et testé", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cws-conn-"));
    const c = await connecter(path.join(dir, "sites.json"));
    try {
      const r = await c.callTool({ name: "connecter_site", arguments: {} });
      assert.ok(!r.isError, texte(r));
      const url = /http:\/\/127\.0\.0\.1:\d+\/[\w-]+/.exec(texte(r))![0];
      const page = await fetch(url);
      assert.match(await page.text(), /name="motDePasse"/);
      const envoi = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          url: "essai.fr",
          hote: "127.0.0.1",
          port: String(srv.site.port),
          utilisateur: "test",
          motDePasse: "secret-du-test",
          protocole: "ftp",
          racine: "/www",
        }).toString(),
      });
      assert.match(await envoi.text(), /connecté/i);
      const sites = await c.callTool({ name: "lister_sites", arguments: {} });
      assert.match(texte(sites), /essai/);
      assert.ok(!texte(sites).includes("secret-du-test"));
      const liste = await c.callTool({ name: "lister_fichiers", arguments: {} });
      assert.ok(!liste.isError, texte(liste));
    } finally {
      await c.close();
    }
  });

  it("réglages du plugin (bouton Configurer) : site utilisable sans sites.json", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cws-plug-"));
    const c = await connecter(path.join(dir, "sites.json"), {
      CLAUDE_PLUGIN_OPTION_ADRESSE: "www.essai-plugin.fr",
      CLAUDE_PLUGIN_OPTION_SERVEUR: "127.0.0.1",
      CLAUDE_PLUGIN_OPTION_IDENTIFIANT: "test",
      CLAUDE_PLUGIN_OPTION_MOT_DE_PASSE: "secret-du-test",
      CLAUDE_PLUGIN_OPTION_PROTOCOLE: "ftp",
      CLAUDE_PLUGIN_OPTION_DOSSIER: "/www",
      CLAUDE_PLUGIN_OPTION_PORT: String(srv.site.port),
    });
    try {
      const sites = await c.callTool({ name: "lister_sites", arguments: {} });
      assert.match(texte(sites), /essai-plugin/);
      assert.ok(!texte(sites).includes("secret-du-test"));
      const liste = await c.callTool({ name: "lister_fichiers", arguments: {} });
      assert.ok(!liste.isError, texte(liste));
    } finally {
      await c.close();
    }
  });

  it("sans fichier de réglages : démarre et renvoie vers /connect-web-site:configurer", async () => {
    const c = await connecter(path.join(cfgDir, "absent", "sites.json"));
    try {
      const r = await c.callTool({ name: "lister_sites", arguments: {} });
      assert.equal(r.isError, true);
      assert.match(texte(r), /\/connect-web-site:configurer/);
    } finally {
      await c.close();
    }
  });
});
