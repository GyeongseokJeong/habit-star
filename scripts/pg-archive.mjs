// Small custom-format PostgreSQL archives. Authenticate the entire dump
// before writing even its first byte to a restore process.
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import {
  closeSync, constants, fstatSync, fsyncSync, linkSync, mkdtempSync, openSync,
  readSync, realpathSync, rmSync, writeFileSync,
} from "node:fs";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

const magic = Buffer.from("HS-PGDMP-01");
const pg = Buffer.from("PGDMP");
const max = 256 * 1024 * 1024;
const nonceSize = 12, tagSize = 16;
const headerSize = magic.length + nonceSize;
const root = realpathSync(resolve(import.meta.dirname, ".."));
function requireOk(value) {
  if (!value) throw Error("Archive guard failed");
}

function externalPath(name) {
  const dest = join(realpathSync(dirname(resolve(name))), basename(name));
  const rel = relative(root, dest);
  requireOk(rel === ".." || rel.startsWith(".." + sep));
  return dest;
}

function readPrivate(path, isKey) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const st = fstatSync(fd);
    requireOk(st.isFile() && st.uid === process.getuid() && !(st.mode & 0o077));
    requireOk(isKey ? st.size === 32 : st.size > headerSize + tagSize + pg.length &&
      st.size <= max + headerSize + tagSize);
    const bytes = Buffer.alloc(st.size);
    let p = 0;
    while (p < bytes.length) {
      const n = readSync(fd, bytes, p, bytes.length - p, null);
      requireOk(n > 0);
      p += n;
    }
    requireOk(readSync(fd, Buffer.alloc(1), 0, 1, null) === 0);
    return bytes;
  } finally {
    closeSync(fd);
  }
}

function publish(path, parts) {
  const dir = mkdtempSync(join(dirname(path), ".seal-"));
  const temp = join(dir, "encrypted");
  try {
    const fd = openSync(temp, "wx", 0o600);
    try {
      for (const part of parts) writeFileSync(fd, part);
      fsyncSync(fd);
    } finally { closeSync(fd); }
    linkSync(temp, path); // Atomic publish, never replace a previous backup.
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

function seal(key, dest) {
  const nonce = randomBytes(nonceSize);
  const cipher = createCipheriv("aes-256-gcm", key, nonce);
  const header = Buffer.concat([magic, nonce]);
  cipher.setAAD(header);
  const parts = [header];
  const chunk = Buffer.alloc(65536);
  const prefix = Buffer.alloc(pg.length);
  let size = 0;
  for (;;) {
    const n = readSync(0, chunk, 0, chunk.length, null);
    if (!n) break;
    if (size < pg.length) chunk.copy(prefix, size, 0, n);
    size += n;
    requireOk(size <= max);
    parts.push(cipher.update(chunk.subarray(0, n)));
  }
  requireOk(size > pg.length && prefix.equals(pg));
  publish(dest, [...parts, cipher.final(), cipher.getAuthTag()]);
}

function openArchive(key, path) {
  const out = fstatSync(1);
  requireOk(out.isFIFO() || out.isSocket());
  const archive = readPrivate(path, false);
  requireOk(archive.subarray(0, magic.length).equals(magic));
  const cipher = createDecipheriv("aes-256-gcm", key, archive.subarray(magic.length, headerSize), { authTagLength: tagSize });
  cipher.setAAD(archive.subarray(0, headerSize));
  cipher.setAuthTag(archive.subarray(-tagSize));
  const data = cipher.update(archive.subarray(headerSize, -tagSize));
  cipher.final(); // GCM tag verified here. Never stream unauthenticated plaintext.
  requireOk(data.subarray(0, pg.length).equals(pg));
  writeFileSync(1, data);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  let key;
  try {
    const [action, secret, archive, ...extra] = process.argv.slice(2);
    requireOk(process.platform !== "win32" && extra.length === 0 && ["seal", "open"].includes(action));
    const src = externalPath(secret), dest = externalPath(archive);
    requireOk(dirname(src) !== dirname(dest));
    key = readPrivate(src, true);
    if (action === "seal") seal(key, dest);
    else openArchive(key, dest);
  } catch {
    console.error("Backup failed. Check seal|open, private key and archive paths, size, dump format and authentication.");
    process.exitCode = 1;
  } finally { key?.fill(0); }
}
