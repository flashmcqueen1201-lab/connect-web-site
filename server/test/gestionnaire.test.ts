import { describe, it, mock } from "node:test";
import assert from "node:assert/strict";
import { GestionnaireConnexions } from "../src/transport/gestionnaire.ts";
import { TransportMemoire } from "../src/transport/memoire.ts";
import { ErreurIntrouvable, type Transport } from "../src/transport/types.ts";
import type { SiteConfig } from "../src/config.ts";

const site: SiteConfig = {
  nom: "s",
  protocole: "ftp",
  hote: "h",
  port: 21,
  utilisateur: "u",
  motDePasse: "p",
  racine: "/",
};

function fabrique(creer: () => Transport = () => new TransportMemoire({ "/a.txt": "A" })) {
  const ouverts: Transport[] = [];
  const fermes: Transport[] = [];
  const ouvrir = async () => {
    const t = creer();
    const fermer = t.fermer.bind(t);
    t.fermer = async () => {
      fermes.push(t);
      await fermer();
    };
    ouverts.push(t);
    return t;
  };
  return { ouvrir, ouverts, fermes };
}

describe("GestionnaireConnexions", () => {
  it("réutilise la même connexion pour un site", async () => {
    const f = fabrique();
    const g = new GestionnaireConnexions(f.ouvrir);
    const t1 = await g.obtenir(site);
    const t2 = await g.obtenir(site);
    await t1.lire("/a.txt");
    await t2.lire("/a.txt");
    assert.equal(f.ouverts.length, 1);
    await g.fermerTout();
  });

  it("exécute les opérations l'une après l'autre", async () => {
    const journal: string[] = [];
    const f = fabrique(() => {
      const t = new TransportMemoire({ "/a.txt": "A" });
      t.lire = async (c: string) => {
        journal.push("début " + c);
        await new Promise((r) => setTimeout(r, 20));
        journal.push("fin " + c);
        return Buffer.from("x");
      };
      return t;
    });
    const g = new GestionnaireConnexions(f.ouvrir);
    const t = await g.obtenir(site);
    await Promise.all([t.lire("/1"), t.lire("/2")]);
    assert.deepEqual(journal, ["début /1", "fin /1", "début /2", "fin /2"]);
    await g.fermerTout();
  });

  it("connexion coupée : rouvre et réessaie une seule fois", async () => {
    let n = 0;
    const f = fabrique(() => {
      const t = new TransportMemoire({ "/a.txt": "A" });
      const numero = ++n;
      if (numero === 1) {
        t.lire = async () => {
          throw Object.assign(new Error("read ECONNRESET"), { code: "ECONNRESET" });
        };
      }
      return t;
    });
    const g = new GestionnaireConnexions(f.ouvrir);
    const t = await g.obtenir(site);
    assert.equal((await t.lire("/a.txt")).toString(), "A");
    assert.equal(f.ouverts.length, 2);
    assert.equal(f.fermes.length, 1);
    await g.fermerTout();
  });

  it("reconnaît le code FTP 421 et « Client is closed »", async () => {
    for (const err of [Object.assign(new Error("421 Timeout"), { code: 421 }), new Error("Client is closed because x")]) {
      let n = 0;
      const f = fabrique(() => {
        const t = new TransportMemoire({ "/a.txt": "A" });
        if (++n === 1)
          t.lire = async () => {
            throw err;
          };
        return t;
      });
      const g = new GestionnaireConnexions(f.ouvrir);
      assert.equal((await (await g.obtenir(site)).lire("/a.txt")).toString(), "A");
      await g.fermerTout();
    }
  });

  it("ne réessaie pas plus d'une fois", async () => {
    const f = fabrique(() => {
      const t = new TransportMemoire();
      t.lire = async () => {
        throw Object.assign(new Error("ETIMEDOUT"), { code: "ETIMEDOUT" });
      };
      return t;
    });
    const g = new GestionnaireConnexions(f.ouvrir);
    await assert.rejects((await g.obtenir(site)).lire("/a"), /ETIMEDOUT/);
    assert.equal(f.ouverts.length, 2);
    await g.fermerTout();
  });

  it("une erreur « introuvable » ne déclenche pas de reconnexion", async () => {
    const f = fabrique(() => new TransportMemoire());
    const g = new GestionnaireConnexions(f.ouvrir);
    await assert.rejects((await g.obtenir(site)).lire("/rien"), ErreurIntrouvable);
    assert.equal(f.ouverts.length, 1);
    await g.fermerTout();
  });

  it("ferme après 60 s d'inactivité puis rouvre au besoin", async () => {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const f = fabrique();
      const g = new GestionnaireConnexions(f.ouvrir);
      const t = await g.obtenir(site);
      await t.lire("/a.txt");
      mock.timers.tick(59_999);
      assert.equal(f.fermes.length, 0);
      mock.timers.tick(1);
      await new Promise((r) => setImmediate(r));
      assert.equal(f.fermes.length, 1);
      await (await g.obtenir(site)).lire("/a.txt");
      assert.equal(f.ouverts.length, 2);
      await g.fermerTout();
    } finally {
      mock.timers.reset();
    }
  });
});
