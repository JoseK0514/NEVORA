import { execFileSync } from "node:child_process";
import { createPrivateKey, sign, X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Tests only. A generated stand-in for Apple's App Store signing chain: a root, an intermediate carrying Apple's
 * intermediate marker (1.2.840.113635.100.6.2.1) and a leaf carrying the App Store marker (1.2.840.113635.100.6.11.1),
 * all P-256. Nothing here is Apple's; production pins Apple Root CA - G3 and never accepts this root.
 */
export type AppleTestChain = {
  rootFingerprint: string;
  x5c: string[];
  sign: (payload: Record<string, unknown>, header?: Record<string, unknown>) => string;
  /** Variants for refusal tests. */
  leafWithoutMarker: string;
};

export function createAppleTestChain(): AppleTestChain {
  const dir = mkdtempSync(join(tmpdir(), "nevora-apple-chain-"));
  const ssl = (...args: string[]) => execFileSync("openssl", args, { cwd: dir, stdio: ["ignore", "ignore", "pipe"] });
  try {
    writeFileSync(join(dir, "ext.cnf"), [
      "[req]", "distinguished_name=dn", "[dn]",
      "[root]", "basicConstraints=critical,CA:TRUE", "keyUsage=critical,keyCertSign,cRLSign",
      "[intermediate]", "basicConstraints=critical,CA:TRUE,pathlen:0", "keyUsage=critical,keyCertSign,cRLSign", "1.2.840.113635.100.6.2.1=ASN1:NULL",
      "[leaf]", "basicConstraints=critical,CA:FALSE", "keyUsage=critical,digitalSignature", "1.2.840.113635.100.6.11.1=ASN1:NULL",
      "[plain]", "basicConstraints=critical,CA:FALSE", "keyUsage=critical,digitalSignature", "",
    ].join("\n"));
    for (const name of ["root", "intermediate", "leaf"])
      ssl("ecparam", "-name", "prime256v1", "-genkey", "-noout", "-out", `${name}.key`);
    ssl("req", "-new", "-x509", "-key", "root.key", "-subj", "/CN=NEVORA Test Root/O=Fictional", "-days", "30",
      "-extensions", "root", "-config", "ext.cnf", "-out", "root.pem");
    const issue = (name: string, issuer: string, extension: string, out: string, subject = name) => {
      ssl("req", "-new", "-config", "ext.cnf", "-key", `${name}.key`, "-subj", `/CN=NEVORA Test ${subject}/O=Fictional`, "-out", `${out}.csr`);
      ssl("x509", "-req", "-in", `${out}.csr`, "-CA", `${issuer}.pem`, "-CAkey", `${issuer}.key`, "-CAcreateserial",
        "-days", "30", "-extfile", "ext.cnf", "-extensions", extension, "-out", `${out}.pem`);
    };
    issue("intermediate", "root", "intermediate", "intermediate");
    issue("leaf", "intermediate", "leaf", "leaf");
    issue("leaf", "intermediate", "plain", "plain", "Plain");
    const der = (file: string) => new X509Certificate(readFileSync(join(dir, file))).raw.toString("base64");
    const root = new X509Certificate(readFileSync(join(dir, "root.pem")));
    const key = createPrivateKey(readFileSync(join(dir, "leaf.key")));
    const x5c = [der("leaf.pem"), der("intermediate.pem"), der("root.pem")];
    return {
      rootFingerprint: root.fingerprint256,
      x5c,
      leafWithoutMarker: der("plain.pem"),
      sign(payload, header = {}) {
        const head = Buffer.from(JSON.stringify({ alg: "ES256", x5c, ...header })).toString("base64url");
        const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
        const signature = sign("sha256", Buffer.from(`${head}.${body}`), { key, dsaEncoding: "ieee-p1363" }).toString("base64url");
        return `${head}.${body}.${signature}`;
      },
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
