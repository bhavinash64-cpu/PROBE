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

function isLocalHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  return h === 'localhost' || h === '::1' || h === '0.0.0.0' || h.endsWith('.localhost');
}

function parseIPv4(ip: string): [number, number, number, number] | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : -1));
  if (nums.some((n) => n < 0 || n > 255)) return null;
  return nums as [number, number, number, number];
}

export function isPrivateOrReservedIp(hostname: string): boolean {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '');

  // IPv6 loopback, unique local (fc00::/7), link-local (fe80::/10), IPv4-mapped loopback/private
  if (h.includes(':')) {
    if (h === '::1' || h === '::') return true;
    if (h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80:')) return true;
    const mapped = h.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
    if (mapped?.[1]) return isPrivateOrReservedIp(mapped[1]);
    return false;
  }

  const ipv4 = parseIPv4(h);
  if (!ipv4) return false;
  const [a, b] = ipv4;

  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (a === 127) return true; // 127.0.0.0/8 (loopback)
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (a >= 224) return true; // multicast & reserved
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

  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_HOSTNAMES.has(host)) {
    return {
      ok: false,
      code: 'SSRF_BLOCKED',
      message: 'Internal cloud metadata hostnames are blocked.',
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
  } else {
    // Even in local_dev / local_only modes, block cloud metadata endpoints.
    if (host === '169.254.169.254' || host.startsWith('169.254.')) {
      return {
        ok: false,
        code: 'SSRF_BLOCKED',
        message: 'Link-local metadata addresses are always blocked.',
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
