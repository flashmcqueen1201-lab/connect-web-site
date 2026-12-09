import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { chargerConfig, resoudreSite, ErreurConfig, MOT_DE_PASSE_FICTIF } from "../src/config.ts";

function ecrireConfig(contenu: unknown): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "cws-config-"));
  const f = path.join(dir, "sites.json");
  fs.writeFileSync(f, typeof contenu === "string" ? contenu : JSON.stringify(contenu));
  return f;
}

const base = { hote: "ftp.exemple.fr", utilisateur: "moi", motDePasse: "motdepasse123" };

describe("chargerConfig", () => {
  it("charge un site et applique le port par défaut", () => {
    const c = chargerConfig(
      ecrireConfig({
        sites: {
          a: { ...base, protocole: "ftp" },
          b: { ...base, protocole: "sftp" },
          c: { ...base, protocole: "ftps" },
        },
      }),
    );
    assert.equal(c.sites.a.port, 21);
    assert.equal(c.sites.b.port, 22);
    assert.equal(c.sites.c.port, 21);
    assert.equal(c.sites.a.nom, "a");
  });

  it("normalise la racine", () => {
    const c = chargerConfig(
      ecrireConfig({
        sites: {
          a: { ...base, protocole: "ftp", racine: "www" },
          b: { ...base, protocole: "ftp", racine: "/www/" },
          c: { ...base, protocole: "ftp" },
        },
      }),
    );
    assert.equal(c.sites.a.racine, "/www");
    assert.equal(c.sites.b.racine, "/www");
    assert.equal(c.sites.c.racine, "/");
  });

  it("fichier absent : renvoie vers la commande de configuration", () => {
    assert.throws(
      () => chargerConfig(path.join(os.tmpdir(), "inexistant-cws", "sites.json")),
      /\/connect-web-site:configurer/,
    );
  });

  it("JSON invalide : erreur claire", () => {
    const f = ecrireConfig("{ pas du json");
    assert.throws(() => chargerConfig(f), ErreurConfig);
    assert.throws(() => chargerConfig(f), /sites\.json[\s\S]*JSON|JSON[\s\S]*sites\.json/);
  });

  it("protocole inconnu : nomme le site et le champ", () => {
    const f = ecrireConfig({ sites: { monsite: { ...base, protocole: "http" } } });
    assert.throws(() => chargerConfig(f), /monsite[\s\S]*protocole/);
  });

  it("hôte manquant : nomme le site et le champ", () => {
    const f = ecrireConfig({ sites: { monsite: { protocole: "ftp", utilisateur: "u", motDePasse: "x" } } });
    assert.throws(() => chargerConfig(f), /monsite[\s\S]*hote/);
  });

  it("les erreurs ne contiennent jamais le mot de passe", () => {
    const f = ecrireConfig({ sites: { monsite: { ...base, protocole: "http" } } });
    assert.throws(
      () => chargerConfig(f),
      (e: Error) => !e.message.includes("motdepasse123"),
    );
  });

  it("sftp avec clé privée sans mot de passe : accepté", () => {
    const c = chargerConfig(
      ecrireConfig({ sites: { a: { protocole: "sftp", hote: "h", utilisateur: "u", cleePrivee: "/cle" } } }),
    );
    assert.equal(resoudreSite(c, "a").cleePrivee, "/cle");
  });
});

describe("resoudreSite", () => {
  it("sans nom prend defaut, puis le seul site s'il n'y en a qu'un", () => {
    const deux = chargerConfig(
      ecrireConfig({ defaut: "b", sites: { a: { ...base, protocole: "ftp" }, b: { ...base, protocole: "ftp" } } }),
    );
    assert.equal(resoudreSite(deux).nom, "b");
    const un = chargerConfig(ecrireConfig({ sites: { seul: { ...base, protocole: "ftp" } } }));
    assert.equal(resoudreSite(un).nom, "seul");
  });

  it("site inconnu : liste les sites existants", () => {
    const c = chargerConfig(
      ecrireConfig({ sites: { alpha: { ...base, protocole: "ftp" }, beta: { ...base, protocole: "ftp" } } }),
    );
    assert.throws(() => resoudreSite(c, "gamma"), /alpha[\s\S]*beta/);
  });

  it("mot de passe fictif : chargement OK mais resoudreSite refuse", () => {
    const c = chargerConfig(
      ecrireConfig({ sites: { a: { ...base, protocole: "ftp", motDePasse: MOT_DE_PASSE_FICTIF } } }),
    );
    assert.throws(() => resoudreSite(c, "a"), ErreurConfig);
    assert.throws(() => resoudreSite(c, "a"), /mot de passe[\s\S]*sites\.json/);
  });
});

describe("correctifs de relecture", () => {
  it("JSON invalide à cause d'un mot de passe sans guillemets : le mot de passe n'apparaît pas", () => {
    const f = ecrireConfig('{"sites":{"a":{"protocole":"ftp","hote":"h","utilisateur":"u","motDePasse": Tr0ub4dor&3xyz}}}');
    assert.throws(
      () => chargerConfig(f),
      (e: Error) => e instanceof ErreurConfig && !e.message.includes("Tr0ub4dor") && !e.message.includes("4dor") && /JSON/.test(e.message),
    );
  });
  it("JSON invalide sur plusieurs lignes : indique la ligne", () => {
    const f = ecrireConfig('{\n  "sites": {\n    "a": { "motDePasse": secret123 }\n  }\n}');
    assert.throws(() => chargerConfig(f), (e: Error) => /ligne 3/.test(e.message) && !e.message.includes("secret123"));
  });
});
