import { decodeProtectedHeader, importSPKI, jwtVerify } from "npm:jose@6.2.15";
import { tokenKid, validKid } from "./receiver.mjs";

export async function createVerifier(service: "byeolharu" | "insaengbook", raw: string) {
  if (raw.length > 35000) throw Error("Invalid keyring");
  const config: unknown = JSON.parse(raw);
  if (!Array.isArray(config) || config.length < 1 || config.length > 4) throw Error("Invalid keyring");
  const keys = new Map<string, CryptoKey>();
  for (const item of config) {
    if (!item || typeof item !== "object" || Object.keys(item).length !== 2 || !validKid(item.kid) ||
        keys.has(item.kid) || typeof item.publicPem !== "string" ||
        !item.publicPem.startsWith("-----BEGIN PUBLIC KEY-----") || item.publicPem.length > 8192) throw Error("Invalid keyring");
    keys.set(item.kid, await importSPKI(item.publicPem, "ES256"));
  }
  return async (token: string) => {
    try {
      const kid = tokenKid(decodeProtectedHeader(token));
      const key = kid ? keys.get(kid) : undefined;
      if (!key) return null;
      const { payload } = await jwtVerify(token, key, {
        algorithms: ["ES256"], typ: "service-admin+jwt", issuer: "service-admin",
        audience: "service-admin:" + service, clockTolerance: 5,
        requiredClaims: ["sub", "jti", "iat", "nbf", "exp"],
      });
      return payload;
    } catch { return null; }
  };
}
