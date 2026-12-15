export type UrlValidation = { ok: true; url: string; host: string } | { ok: false; error: string };

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|0\.0\.0\.0|\[?::1\]?)/i;

/**
 * Validates a website address for a hosted scan. A missing scheme defaults to
 * https. Local and private addresses are rejected: hosted scanners cannot reach
 * them, the CLI can.
 */
export function validateScanUrl(input: string): UrlValidation {
  const raw = input.trim();
  if (!raw) return { ok: false, error: "Enter the address of the site you want to scan." };
  if (/\s/.test(raw)) return { ok: false, error: "A website address can't contain spaces." };

  const hasScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
  if (hasScheme && !/^https?:\/\//i.test(raw)) {
    return { ok: false, error: "Only http and https addresses can be scanned." };
  }

  let parsed: URL;
  try {
    parsed = new URL(hasScheme ? raw : `https://${raw}`);
  } catch {
    return { ok: false, error: "That doesn't look like a valid website address." };
  }

  const host = parsed.hostname;
  if (PRIVATE_HOST.test(host)) {
    return {
      ok: false,
      error: "Hosted scans can't reach local addresses. Use the Probe CLI to scan localhost.",
    };
  }
  if (!host.includes(".") || /^\.|\.$|\.\./.test(host) || !/\.[a-z]{2,}$/i.test(host)) {
    return { ok: false, error: "Include a full domain, like https://example.com." };
  }

  const path = parsed.pathname === "/" ? "" : parsed.pathname;
  return { ok: true, url: `${parsed.protocol}//${parsed.host}${path}${parsed.search}`, host: parsed.host };
}
