import { it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { Transport } from "../src/transport/types.ts";

/** Même série de vérifications pour chaque transport réel. `base` = dossier distant de test. */
export function batterieTransport(obtenir: () => Transport, base: () => string) {
  const c = (p: string) => `${base()}/${p}`;

  it("écrit puis relit un fichier", async () => {
    await obtenir().ecrire(c("a.txt"), Buffer.from("bonjour"));
    assert.equal((await obtenir().lire(c("a.txt"))).toString(), "bonjour");
  });

  it("liste avec type et taille", async () => {
    await obtenir().ecrire(c("liste/f.txt"), Buffer.from("12345"));
    await obtenir().creerDossier(c("liste/sous"));
    const l = await obtenir().lister(c("liste"));
    const f = l.find((e) => e.nom === "f.txt");
    const d = l.find((e) => e.nom === "sous");
    assert.equal(f?.type, "fichier");
    assert.equal(f?.taille, 5);
    assert.equal(d?.type, "dossier");
  });

  it("stat d'un absent renvoie null", async () => {
    assert.equal(await obtenir().stat(c("absent.txt")), null);
    assert.equal(await obtenir().stat(c("absent/x/y.txt")), null);
  });

  it("stat d'un dossier et d'un fichier", async () => {
    await obtenir().ecrire(c("st/f.txt"), Buffer.from("x"));
    assert.equal((await obtenir().stat(c("st")))?.type, "dossier");
    assert.equal((await obtenir().stat(c("st/f.txt")))?.type, "fichier");
  });

  it("crée des dossiers imbriqués, sans erreur s'ils existent", async () => {
    await obtenir().creerDossier(c("x/y/z"));
    await obtenir().creerDossier(c("x/y/z"));
    assert.equal((await obtenir().stat(c("x/y/z")))?.type, "dossier");
  });

  it("écrit dans un dossier parent inexistant", async () => {
    await obtenir().ecrire(c("p/q/r.txt"), Buffer.from("ok"));
    assert.equal((await obtenir().lire(c("p/q/r.txt"))).toString(), "ok");
  });

  it("renomme, supprime un fichier et un dossier vide", async () => {
    await obtenir().ecrire(c("r/a.txt"), Buffer.from("1"));
    await obtenir().renommer(c("r/a.txt"), c("r/b.txt"));
    assert.equal(await obtenir().stat(c("r/a.txt")), null);
    await obtenir().supprimerFichier(c("r/b.txt"));
    assert.equal(await obtenir().stat(c("r/b.txt")), null);
    await obtenir().supprimerDossier(c("r"));
    assert.equal(await obtenir().stat(c("r")), null);
  });

  it("refuse de supprimer un dossier non vide", async () => {
    await obtenir().ecrire(c("nv/f.txt"), Buffer.from("1"));
    await assert.rejects(obtenir().supprimerDossier(c("nv")));
    assert.ok(await obtenir().stat(c("nv/f.txt")));
  });

  it("envoie et télécharge un binaire à l'octet près", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cws-bin-"));
    const octets = Buffer.from(Array.from({ length: 70000 }, (_, i) => i % 256));
    fs.writeFileSync(path.join(dir, "img.png"), octets);
    await obtenir().envoyerFichier(path.join(dir, "img.png"), c("images/img.png"));
    await obtenir().telechargerFichier(c("images/img.png"), path.join(dir, "retour.png"));
    assert.deepEqual(fs.readFileSync(path.join(dir, "retour.png")), octets);
  });

  it("gère un nom accentué avec espace", async () => {
    await obtenir().ecrire(c("à propos.html"), Buffer.from("<p>é</p>"));
    const l = await obtenir().lister(base());
    assert.ok(l.some((e) => e.nom === "à propos.html"), JSON.stringify(l.map((e) => e.nom)));
    assert.equal((await obtenir().lire(c("à propos.html"))).toString(), "<p>é</p>");
  });
}
