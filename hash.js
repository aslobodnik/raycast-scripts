#!/usr/bin/env node

// Required parameters:
// @raycast.schemaVersion 1
// @raycast.title Hash Generator
// @raycast.mode silent

// Optional parameters:
// @raycast.icon 🔑
// @raycast.argument1 { "type": "text", "placeholder": "text" }
// @raycast.argument2 { "type": "text", "placeholder": "sha|keccak", "optional": true }
// @raycast.packageName Hash Generator

// Documentation:
// @raycast.author slobo
// @raycast.authorURL https://slobo.xyz

import { keccak256, sha256, stringToHex } from "viem";
import clipboard from "clipboardy";

const input = process.argv.slice(2)[0];
const hashType = (process.argv.slice(2)[1] || "keccak").toLowerCase();

if (!input) {
  console.log("Please provide text to hash");
  process.exit(1);
}

let hash;

if (hashType === "sha" || hashType === "sha256") {
  // Create SHA-256 hash using viem
  hash = sha256(stringToHex(input));
} else if (hashType === "keccak") {
  // Create Keccak-256 hash using viem
  hash = keccak256(stringToHex(input));
} else {
  console.log("Invalid hash type. Use 'sha' or 'keccak'");
  process.exit(1);
}

// Copy to clipboard
clipboard.writeSync(hash);
console.log(`${hashType === 'sha' || hashType === 'sha256' ? 'SHA-256' : 'Keccak-256'} hash copied to clipboard`);