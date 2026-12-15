import { readFileSync } from "node:fs";
import { catalog, releases, checkCollectionReleases } from "./collection-catalog.mjs";

if (process.argv.length !== 3) throw Error("Expected a JSON file containing only server claimable IDs");
const server = JSON.parse(readFileSync(process.argv[2], "utf8"));
checkCollectionReleases(catalog, releases, server);
console.log("PASS: server and app claimable collections match (%d)", server.length);
