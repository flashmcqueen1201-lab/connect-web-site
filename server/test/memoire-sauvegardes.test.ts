import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { TransportMemoire } from "../src/transport/memoire.ts";
import { ErreurIntrouvable } from "../src/transport/types.ts";
import { Sauvegardes } from "../src/sauvegardes.ts";

describe("TransportMemoire", () => {
  it("écrire crée les dossiers parents", async () => {
    const t = new TransportMemoire();
    await t.ecrire("/www/a/b.txt", Buffer.from("x"));
    assert.equal((await t.stat("/www/a"))?.type, "dossier");
    const l = await t.lister("/www");
    assert.deepEqual(
      l.map((e) => [e.nom, e.type]),
      [["a", "dossier"]],
    );
    assert.equal((await t.lire("/www/a/b.txt")).toString(), "x");
  });
  it("lire un absent lève ErreurIntrouvable", async () => {
    const t = new TransportMemoire();
    await assert.rejects(t.lire("/www/rien"), ErreurIntrouvable);
  });
  it("stat d'un absent renvoie null", async () => {
    assert.equal(await new TransportMemoire().stat("/x"), null);
  });
  it("supprimerDossier refuse un dossier non vide", async () => {
    const t = new TransportMemoire({ "/www/d/f.txt": "1" });
    await assert.rejects(t.supprimerDossier("/www/d"));
    await t.supprimerFichier("/www/d/f.txt");
    await t.supprimerDossier("/www/d");
    assert.equal(await t.stat("/www/d"), null);
  });
  it("lister un fichier lève une erreur", async () => {
    const t = new TransportMemoire({ "/www/f.txt": "1" });
    await assert.rejects(t.lister("/www/f.txt"));
  });
  it("renommer déplace un fichier", async () => {
    const t = new TransportMemoire({ "/www/a.txt": "1" });
    await t.renommer("/www/a.txt", "/www/b.txt");
    assert.equal(await t.stat("/www/a.txt"), null);
    assert.equal((await t.lire("/www/b.txt")).toString(), "1");
  });
});

function dossierTemp() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "cws-sauv-"));
}

describe("Sauvegardes", () => {
  it("sauvegarde le contenu exact et écrit le journal", async () => {
    const base = dossierTemp();
    const s = new Sauvegardes(base, "monsite");
    const contenu = Buffer.from([0, 1, 2, 255]);
    const e = await s.sauvegarder("pages/index.html", contenu, "ecrire");
    assert.match(e.id, /^\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}-\d{3}(-\d+)?$/);
    assert.deepEqual(fs.readFileSync(path.join(base, "monsite", e.id, "pages", "index.html")), contenu);
    const journal = fs.readFileSync(path.join(base, "monsite", "journal.jsonl"), "utf8").trim().split("\n");
    assert.equal(journal.length, 1);
    assert.equal(JSON.parse(journal[0]).chemin, "pages/index.html");
    assert.equal(e.taille, 4);
    assert.equal(e.action, "ecrire");
  });
  it("deux sauvegardes rapprochées ont des id différents", async () => {
    const s = new Sauvegardes(dossierTemp(), "s");
    const a = await s.sauvegarder("a", Buffer.from("1"), "ecrire");
    const b = await s.sauvegarder("a", Buffer.from("2"), "ecrire");
    assert.notEqual(a.id, b.id);
    assert.equal((await s.lire(a.id)).contenu.toString(), "1");
    assert.equal((await s.lire(b.id)).contenu.toString(), "2");
  });
  it("lister filtre par chemin, plus récent d'abord", async () => {
    const s = new Sauvegardes(dossierTemp(), "s");
    const a1 = await s.sauvegarder("index.html", Buffer.from("1"), "ecrire");
    await s.sauvegarder("autre.html", Buffer.from("x"), "supprimer");
    const a2 = await s.sauvegarder("index.html", Buffer.from("2"), "ecrire");
    const l = await s.lister("index.html");
    assert.deepEqual(
      l.map((e) => e.id),
      [a2.id, a1.id],
    );
    assert.equal((await s.lister()).length, 3);
  });
  it("lister sans journal renvoie une liste vide", async () => {
    assert.deepEqual(await new Sauvegardes(dossierTemp(), "s").lister(), []);
  });
  it("lire un id inconnu lève une erreur claire", async () => {
    const s = new Sauvegardes(dossierTemp(), "s");
    await assert.rejects(s.lire("2020-01-01_00-00-00-000"), /sauvegarde.*introuvable/i);
  });
});
