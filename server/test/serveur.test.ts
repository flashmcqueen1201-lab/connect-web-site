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

async function connecter(cheminConfig: string) {
  const client = new Client({ name: "test", version: "0" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [DIST],
      env: { ...(process.env as Record<string, string>), CONNECT_WEB_SITE_CONFIG: cheminConfig },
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

  it("expose exactement les 12 outils, décrits en français", async () => {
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
      assert.equal((await c.listTools()).tools.length, 12);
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
