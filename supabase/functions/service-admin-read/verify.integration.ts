import { generateKeyPair, exportSPKI, SignJWT } from "npm:jose@6.2.15";
import { createVerifier } from "./verify.ts";
import { bindVerifiedRead, bodyHash } from "./receiver.mjs";

Deno.test("actual ES256 verification, wrong key/audience and body binding", async () => {
  const first = await generateKeyPair("ES256", { extractable: true });
  const other = await generateKeyPair("ES256", { extractable: true });
  const ring = JSON.stringify([{ kid: "fixture", publicPem: await exportSPKI(first.publicKey) }]);
  const verify = await createVerifier("byeolharu", ring);
  const wrongService = await createVerifier("insaengbook", ring);
  const now = Math.floor(Date.now() / 1000);
  const jti = "00000000-0000-4000-8000-000000000001";
  const bytes = new TextEncoder().encode(JSON.stringify({contractVersion:"1",service:"byeolharu",operation:"overview",requestId:jti,input:{}}));
  const claims = {iss:"service-admin",aud:"service-admin:byeolharu",sub:"00000000-0000-4000-8000-000000000002",jti,iat:now,nbf:now,exp:now+60,service:"byeolharu",operation:"overview",scopes:["overview:read"],bodySha256:await bodyHash(bytes),contractVersion:"1"};
  const header = {alg:"ES256",typ:"service-admin+jwt",kid:"fixture"};
  const token = await new SignJWT(claims).setProtectedHeader(header).sign(first.privateKey);
  const forged = await new SignJWT(claims).setProtectedHeader(header).sign(other.privateKey);
  const payload = await verify(token);
  if (!payload || !await bindVerifiedRead(payload,bytes,"byeolharu",now)) throw Error("valid request refused");
  if (await verify(forged) || await wrongService(token) ||
      await bindVerifiedRead(payload,new TextEncoder().encode("{}"),"byeolharu",now) ||
      await bindVerifiedRead(payload,bytes,"byeolharu",now+60)) throw Error("invalid request accepted");
});
