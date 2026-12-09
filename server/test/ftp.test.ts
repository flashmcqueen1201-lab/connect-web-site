import { describe, it, before, after } from "node:test";
import assert from "node:assert/strict";
import { ouvrirFtp } from "../src/transport/ftp.ts";
import type { Transport } from "../src/transport/types.ts";
import { demarrerFtp } from "./aide-ftp.ts";
import { batterieTransport } from "./batterie-transport.ts";

describe("transport FTP (serveur local)", () => {
  let srv: Awaited<ReturnType<typeof demarrerFtp>>;
  let t: Transport;

  before(async () => {
    srv = await demarrerFtp();
    t = await ouvrirFtp(srv.site);
  });
  after(async () => {
    await t?.fermer();
    await srv?.arreter();
  });

  batterieTransport(() => t, () => "/www");

  it("mauvais mot de passe : erreur sans le mot de passe essayé", async () => {
    await assert.rejects(
      ouvrirFtp({ ...srv.site, motDePasse: "faux-mdp-xyz" }),
      (e: Error) => !e.message.includes("faux-mdp-xyz"),
    );
  });

  it("refuse un site sans mot de passe", async () => {
    await assert.rejects(ouvrirFtp({ ...srv.site, motDePasse: undefined }), /mot de passe/);
  });
});
