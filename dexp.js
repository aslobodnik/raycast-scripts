#!/usr/bin/env node

// Required parameters:
// @raycast.schemaVersion 1
// @raycast.title Domain RDAP: Expiry, Registrar, DNSSEC, NS
// @raycast.mode fullOutput

// Optional parameters:
// @raycast.icon ⏳
// @raycast.packageName Domains
// @raycast.argument1 { "type": "text", "placeholder": "domain (e.g. slobo.xyz)" }

// Documentation:
// @raycast.author slobo
// @raycast.authorURL https://slobo.xyz

// Raycast runs on Node 18+, so global fetch is available.

const input = (process.argv[2] || "").trim();
if (!input) {
  console.error("❌ Please provide a domain (e.g. slobo.xyz)");
  process.exit(1);
}

const domain = normalizeDomain(input);

(async () => {
  try {
    const json = await getRDAP(domain);

    const expiry = eventsToExpiry(json.events);
    const { registrarName, registrarIanaId } = extractRegistrar(
      json.entities || []
    );
    const dnssecEnabled = !!json?.secureDNS?.delegationSigned;
    const nameservers = (json.nameservers || [])
      .map((n) => n.ldhName || n.unicodeName)
      .filter(Boolean);

    // Pretty print
    console.log(`Domain:      ${domain}`);
    console.log(`Expires:     ${expiry || "-"}`);
    console.log(
      `Registrar:   ${registrarName || "-"}${
        registrarIanaId ? ` (IANA ${registrarIanaId})` : ""
      }`
    );
    console.log(`DNSSEC:      ${dnssecEnabled ? "Enabled" : "Disabled"}`);
    if (nameservers.length) {
      console.log("Nameservers:");
      for (const ns of nameservers) console.log(`  - ${ns}`);
    } else {
      console.log("Nameservers: -");
    }
  } catch (err) {
    console.error(`❌ ${domain}: ${err.message}`);
    console.error(
      `   Tip: try again, or check via your registrar / ICANN Lookup.`
    );
    process.exit(1);
  }
})().catch((e) => {
  console.error("Unexpected error:", e);
  process.exit(1);
});

// ---------------- helpers ----------------

function normalizeDomain(d) {
  let s = d.replace(/^https?:\/\//i, "");
  s = s.split("/")[0] || d;
  return s;
}

async function getRDAP(d) {
  // Try rdap.org (universal router) first
  try {
    return await rdapFetchJSON(
      `https://rdap.org/domain/${encodeURIComponent(d)}`
    );
  } catch (_) {
    // Fallbacks for common registries
    const fallbacks = [
      `https://rdap.identitydigital.services/rdap/domain/${encodeURIComponent(
        d
      )}`, // many new gTLDs
      `https://rdap.centralnic.com/${encodeURIComponent(d)}`, // .xyz, .link, etc.
      // You can add more here if needed (e.g., Verisign for .com/.net):
      // `https://rdap.verisign.com/com/v1/domain/${encodeURIComponent(d)}`,
    ];
    for (const url of fallbacks) {
      try {
        return await rdapFetchJSON(url);
      } catch {
        // try next
      }
    }
    throw new Error("RDAP query failed on all endpoints");
  }
}

async function rdapFetchJSON(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000); // 8s timeout
  try {
    const res = await fetch(url, {
      redirect: "follow",
      headers: {
        accept: "application/rdap+json, application/json;q=0.9, */*;q=0.1",
        "user-agent": "raycast-rdap/1.1",
      },
      signal: controller.signal,
    });

    const text = await res.text();
    try {
      return JSON.parse(text);
    } catch {
      const snippet = text.slice(0, 200).replace(/\s+/g, " ");
      throw new Error(
        `Non-JSON or empty RDAP response (status ${res.status}). Snippet: ${
          snippet || "<empty>"
        }`
      );
    }
  } finally {
    clearTimeout(timer);
  }
}

function eventsToExpiry(events = []) {
  for (const e of events) {
    const a = String(e.eventAction || "").toLowerCase();
    if (
      a === "expiration" ||
      a === "expiry" ||
      a === "registration expiration" ||
      a === "domain expiration"
    ) {
      const d = e.eventDate;
      if (d) return d.split("T")[0];
    }
  }
  return null;
}

function extractRegistrar(entities = []) {
  // Find the entity with role "registrar"
  const ent = entities.find((e) =>
    (e.roles || [])
      .map(String)
      .map((x) => x.toLowerCase())
      .includes("registrar")
  );
  if (!ent) return { registrarName: null, registrarIanaId: null };

  // Registrar name: from vcardArray "fn"
  let registrarName = null;
  const v = ent.vcardArray;
  if (Array.isArray(v) && v[0] === "vcard" && Array.isArray(v[1])) {
    const fn = v[1].find((row) => row[0] === "fn");
    if (fn && fn[3]) registrarName = String(fn[3]);
  }

  // IANA Registrar ID can be in publicIds or echoed at top-level publicIds
  let registrarIanaId = null;
  if (Array.isArray(ent.publicIds)) {
    const pid = ent.publicIds.find((p) =>
      /iana registrar id/i.test(p.type || "")
    );
    if (pid && pid.identifier) registrarIanaId = String(pid.identifier);
  }

  return { registrarName, registrarIanaId };
}
