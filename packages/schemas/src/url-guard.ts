import type { ExecutionMode } from './index.js';

export type UrlValidationResult =
  | { ok: true; url: string; hostname: string; isLocalhost: boolean }
  | { ok: false; code: 'INVALID_URL' | 'UNSUPPORTED_PROTOCOL' | 'SSRF_BLOCKED' | 'LOCALHOST_REQUIRES_CLI'; message: string };

const BLOCKED_HOSTNAMES = new Set([
  'metadata.google.internal',
  'metadata.goog',
  'metadata.aws.internal',
  'localhost.localdomain',
]);

function normalizeHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
}

function isLocalHostname(hostname: string): boolean {
  const h = normalizeHost(hostname);
  return (
    h === 'localhost' ||
    h === '::1' ||
    h === '0:0:0:0:0:0:0:1' ||
    h === '0.0.0.0' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.internal') ||
    h.endsWith('.arpa')
  );
}

function parseIPv4(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return null;
  return nums as [number, number, number, number];
}

function decodeHexMappedIpv4(h: string): string | null {
  const m = h.match(/(?:^|:)ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i);
  if (!m?.[1] || !m?.[2]) return null;
  const hi = parseInt(m[1], 16);
  const lo = parseInt(m[2], 16);
  if (!Number.isFinite(hi) || !Number.isFinite(lo)) return null;
  return `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
}

export function isMetadataAddress(hostname: string): boolean {
  const h = normalizeHost(hostname);
  if (BLOCKED_HOSTNAMES.has(h)) return true;
  if (h === '169.254.169.254' || h.startsWith('169.254.')) return true;
  if (h === 'fd00:ec2::254') return true;
  const mappedDec = h.match(/(?:^|:)ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
  if (mappedDec && mappedDec.startsWith('169.254.')) return true;
  const mappedHex = decodeHexMappedIpv4(h);
  if (mappedHex && mappedHex.startsWith('169.254.')) return true;
  return false;
}

export function isPrivateOrReservedIp(hostname: string): boolean {
  const h = normalizeHost(hostname);

  // IPv6 loopback, unspecified, ULA (fc00::/7), link-local (fe80::/10), multicast (ff00::/8),
  // NAT64 (64:ff9b::), 6to4 tunneling (2002::/16), EC2 IMDSv6, and IPv4-mapped/translated forms
  if (h.includes(':')) {
    if (
      h === '::1' ||
      h === '::' ||
      h === '0:0:0:0:0:0:0:1' ||
      h === '0:0:0:0:0:0:0:0'
    ) {
      return true;
    }
    if (/^(?:fc|fd|fe[89ab]|ff)/i.test(h)) return true;
    if (/^64:ff9b:(?:1:)?/i.test(h)) return true;
    if (h.includes('::ffff:') || h.startsWith('::ffff:')) {
      const dec = h.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/i)?.[1];
      if (dec) return isPrivateOrReservedIp(dec);
    }
    // 6to4 embeds IPv4 in groups 2 & 3: 2002:<hi>:<lo>::
    const sixToFour = h.match(/^2002:([0-9a-f]{1,4}):([0-9a-f]{1,4})(?::|$)/i);
    if (sixToFour?.[1] && sixToFour?.[2]) {
      const hi = parseInt(sixToFour[1], 16);
      const lo = parseInt(sixToFour[2], 16);
      const embedded = `${(hi >> 8) & 255}.${hi & 255}.${(lo >> 8) & 255}.${lo & 255}`;
      if (isPrivateOrReservedIp(embedded)) return true;
    }
    const mapped = h.match(/(?:^|:)ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mapped?.[1]) return isPrivateOrReservedIp(mapped[1]);
    const mappedHex = decodeHexMappedIpv4(h);
    if (mappedHex) return isPrivateOrReservedIp(mappedHex);
    return false;
  }

  const ipv4 = parseIPv4(h);
  if (!ipv4) return false;
  const [a, b, c] = ipv4;

  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 TEST-NET-1
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && c === 100) return true; // 198.51.100.0/24 TEST-NET-2
  if (a === 203 && b === 0 && c === 113) return true; // 203.0.113.0/24 TEST-NET-3
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a >= 224) return true; // multicast & reserved (240.0.0.0/4)
  return false;
}

/**
 * Validates target URLs for Probe audits.
 * Note: This is defense-in-depth Layer 1. Cloud workers MUST ALSO enforce
 * connection-time IP filtering via an egress proxy to prevent DNS rebinding.
 */
export function validateTargetUrl(
  rawInput: string,
  mode: ExecutionMode = 'safe_cloud'
): UrlValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, code: 'INVALID_URL', message: 'Please enter a website URL.' };
  }

  const candidate = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, code: 'INVALID_URL', message: 'That does not look like a valid URL.' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return {
      ok: false,
      code: 'UNSUPPORTED_PROTOCOL',
      message: 'Only http:// and https:// URLs are supported.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: 'URLs with embedded credentials are not allowed.',
    };
  }

  const host = normalizeHost(parsed.hostname);
  if (BLOCKED_HOSTNAMES.has(host) || isMetadataAddress(host)) {
    return {
      ok: false,
      code: 'SSRF_BLOCKED',
      message: 'Internal cloud metadata hostnames and link-local endpoints are blocked.',
    };
  }

  const isLocal = isLocalHostname(host) || host.startsWith('127.');

  if (mode === 'safe_cloud') {
    if (isLocal) {
      return {
        ok: false,
        code: 'LOCALHOST_REQUIRES_CLI',
        message: 'Cloud scans cannot reach localhost. Use the Probe CLI (npx probe) instead.',
      };
    }
    if (isPrivateOrReservedIp(host)) {
      return {
        ok: false,
        code: 'SSRF_BLOCKED',
        message: 'Private, loopback, and reserved IP ranges are blocked for cloud scans.',
      };
    }
  }

  parsed.hash = '';
  return { ok: true, url: parsed.toString(), hostname: parsed.hostname, isLocalhost: isLocal };
}

export type HostIpLookupFn = (hostname: string) => Promise<string[]>;

/**
 * Layer 2 SSRF defense: resolves hostname DNS records and rejects domains
 * resolving to loopback, RFC1918 private networks, link-local, or metadata IPs
 * (preventing DNS rebinding attacks before worker dispatch or browser launch).
 */
export async function resolveAndValidateTargetUrl(
  rawInput: string,
  mode: ExecutionMode = 'safe_cloud',
  lookupIps: HostIpLookupFn
): Promise<UrlValidationResult> {
  const base = validateTargetUrl(rawInput, mode);
  if (!base.ok) return base;
  if (mode !== 'safe_cloud') return base;

  // Raw IP literals are already checked synchronously above
  if (isPrivateOrReservedIp(base.hostname)) {
    return {
      ok: false,
      code: 'SSRF_BLOCKED',
      message: 'Private, loopback, and reserved IP ranges are blocked for cloud scans.',
    };
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(base.hostname) || base.hostname.includes(':')) {
    return base;
  }

  let resolvedIps: string[];
  try {
    resolvedIps = await lookupIps(base.hostname);
  } catch {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: `Could not resolve DNS records for ${base.hostname}.`,
    };
  }

  if (resolvedIps.length === 0) {
    return {
      ok: false,
      code: 'INVALID_URL',
      message: `No public DNS records returned for ${base.hostname}.`,
    };
  }

  for (const ip of resolvedIps) {
    if (isPrivateOrReservedIp(ip)) {
      return {
        ok: false,
        code: 'SSRF_BLOCKED',
        message: `DNS resolution for ${base.hostname} pointed to restricted internal IP (${ip}).`,
      };
    }
  }

  return base;
}
