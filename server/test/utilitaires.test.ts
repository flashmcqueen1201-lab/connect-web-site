import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { resoudreChemin, cheminRelatif, ErreurChemin } from "../src/chemins.ts";
import { masquer } from "../src/secrets.ts";
import { estBinaire, decoder, encoder, encodable } from "../src/encodage.ts";

describe("resoudreChemin", () => {
  it("joint au dossier racine", () => {
    assert.equal(resoudreChemin("/www", "index.html"), "/www/index.html");
    assert.equal(resoudreChemin("/www", "/index.html"), "/www/index.html");
  });
  it("accepte les séparateurs Windows", () => {
    assert.equal(resoudreChemin("/www", "images\\logo.png"), "/www/images/logo.png");
  });
  it("vide ou point = la racine", () => {
    assert.equal(resoudreChemin("/www", ""), "/www");
    assert.equal(resoudreChemin("/www", "."), "/www");
  });
  it("normalise les .. internes", () => {
    assert.equal(resoudreChemin("/www", "a/../b.html"), "/www/b.html");
  });
  it("refuse de sortir de la racine", () => {
    assert.throws(() => resoudreChemin("/www", "../secret"), ErreurChemin);
    assert.throws(() => resoudreChemin("/www", "a/../../x"), ErreurChemin);
    assert.throws(() => resoudreChemin("/www", "\\..\\x"), ErreurChemin);
  });
  it("ne refuse pas un nom qui commence comme la racine", () => {
    assert.throws(() => resoudreChemin("/www", "../www2/x"), ErreurChemin);
  });
  it("racine / : on reste dans /", () => {
    assert.equal(resoudreChemin("/", "../x"), "/x");
  });
});

describe("cheminRelatif", () => {
  it("rend le chemin relatif à la racine", () => {
    assert.equal(cheminRelatif("/www", "/www/a/b.html"), "a/b.html");
    assert.equal(cheminRelatif("/www", "/www"), ".");
    assert.equal(cheminRelatif("/", "/a.html"), "a.html");
  });
});

describe("masquer", () => {
  it("remplace les secrets par ***", () => {
    assert.equal(masquer("échec pour motdepasse123", ["motdepasse123"]), "échec pour ***");
    assert.equal(masquer("x motdepasse123 y motdepasse123", ["motdepasse123"]), "x *** y ***");
  });
  it("ignore les secrets vides, absents ou trop courts", () => {
    assert.equal(masquer("abc ab", [undefined, "", "ab"]), "abc ab");
  });
  it("gère les caractères spéciaux d'expression régulière", () => {
    assert.equal(masquer("pw a.b*c(", ["a.b*c("]), "pw ***");
  });
});

describe("encodage", () => {
  it("détecte le binaire par un octet nul", () => {
    assert.equal(estBinaire(Buffer.from([0x89, 0x50, 0x00])), true);
    assert.equal(estBinaire(Buffer.from("<html>é</html>")), false);
  });
  it("décode l'UTF-8", () => {
    assert.deepEqual(decoder(Buffer.from("café", "utf8")), { texte: "café", encodage: "utf-8" });
  });
  it("replie sur windows-1252 (Latin-1 étendu)", () => {
    assert.deepEqual(decoder(Buffer.from([0x63, 0x61, 0x66, 0xe9])), { texte: "café", encodage: "windows-1252" });
    assert.equal(decoder(Buffer.from([0x80, 0x9c, 0x92, 0xe9])).texte, "€œ’é");
  });
  it("encode € œ ’ … en windows-1252", () => {
    assert.deepEqual(encoder("€œ’…é", "windows-1252"), Buffer.from([0x80, 0x9c, 0x92, 0x85, 0xe9]));
  });
  it("sait dire si un texte tient en windows-1252", () => {
    assert.equal(encodable("10 € — cœur", "windows-1252"), true);
    assert.equal(encodable("flèche →", "windows-1252"), false);
    assert.equal(encodable("😀", "utf-8"), true);
  });
  it("retire le BOM UTF-8", () => {
    const r = decoder(Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from("ok")]));
    assert.equal(r.texte, "ok");
    assert.equal(r.encodage, "utf-8");
  });
  it("encode en Latin-1 et fait l'aller-retour", () => {
    assert.equal(encoder("café", "windows-1252").length, 4);
    for (const e of ["utf-8", "windows-1252"] as const) {
      assert.equal(decoder(encoder("Élève à l'école", e)).texte, "Élève à l'école");
    }
  });
});

describe("chemin absolu du serveur (correctif de relecture)", () => {
  it("/www/index.html avec la racine /www vise /www/index.html, pas /www/www/index.html", () => {
    assert.equal(resoudreChemin("/www", "/www/index.html"), "/www/index.html");
    assert.equal(resoudreChemin("/www", "/www"), "/www");
    assert.equal(resoudreChemin("/www", "\\www\\img\\a.png"), "/www/img/a.png");
  });
  it("ne retire pas un préfixe qui ressemble seulement à la racine", () => {
    assert.equal(resoudreChemin("/www", "/wwwx/a"), "/www/wwwx/a");
    assert.equal(resoudreChemin("/www", "www/index.html"), "/www/www/index.html");
  });
});
