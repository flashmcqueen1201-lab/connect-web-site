import { describe, before, after } from "node:test";
import { ouvrirSftp } from "../src/transport/sftp.ts";
import type { Transport } from "../src/transport/types.ts";
import { batterieTransport } from "./batterie-transport.ts";

const { SFTP_TEST_HOTE, SFTP_TEST_UTILISATEUR, SFTP_TEST_MOT_DE_PASSE, SFTP_TEST_PORT } = process.env;
const actif = Boolean(SFTP_TEST_HOTE && SFTP_TEST_UTILISATEUR && SFTP_TEST_MOT_DE_PASSE);

describe("transport SFTP (serveur réel)", { skip: actif ? false : "SFTP_TEST_* non défini" }, () => {
  let t: Transport;
  const base = `/tmp/connect-web-site-test-${Date.now()}`;

  before(async () => {
    t = await ouvrirSftp({
      nom: "test",
      protocole: "sftp",
      hote: SFTP_TEST_HOTE!,
      port: Number(SFTP_TEST_PORT ?? 22),
      utilisateur: SFTP_TEST_UTILISATEUR!,
      motDePasse: SFTP_TEST_MOT_DE_PASSE!,
      racine: "/",
    });
    await t.creerDossier(base);
  });
  after(async () => {
    await t?.fermer();
  });

  batterieTransport(() => t, () => base);
});
