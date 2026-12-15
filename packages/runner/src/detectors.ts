import type { HeaderFinding, SecretFinding } from './types.js';

const DESTRUCTIVE_PATTERN =
  /\b(delete|remove|destroy|purge|erase|wipe|pay|purchase|buy|checkout|order|subscribe|upgrade|billing|logout|log out|sign out|signout|cancel plan|deactivate|reset password|close account|drop)\b/i;

export function isDestructiveLabel(text: string): boolean {
  return DESTRUCTIVE_PATTERN.test(text);
}

/** Filters framework background link prefetches (e.g. Next.js `?_rsc=`) from slow-API latency penalties. */
export function isBackgroundPrefetch(
  url: string,
  headers: Record<string, string | undefined> = {}
): boolean {
  if (/[?&]_rsc=/.test(url)) return true;
  if (headers['next-router-prefetch'] === '1') return true;
  if (headers['x-nextjs-data'] === '1') return true;
  const purpose = (headers['sec-purpose'] ?? headers['purpose'] ?? '').toLowerCase();
  if (purpose.includes('prefetch')) return true;
  return false;
}

export function isSkippedCrawlUrl(rawHref: string, origin: string): string | null {
  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.startsWith('#')) return null;
  if (/^(mailto|tel|javascript|data|blob):/i.test(trimmed)) return null;
  if (/\.(pdf|zip|tar|gz|dmg|exe|png|jpe?g|webp|svg|ico|woff2?|mp4|mp3)$/i.test(trimmed)) return null;
  try {
    const resolved = new URL(trimmed, origin);
    if (resolved.origin !== origin) return null;
    if (isDestructiveLabel(resolved.pathname + resolved.search)) return null;
    return `${resolved.origin}${resolved.pathname}${resolved.search}`;
  } catch {
    return null;
  }
}

const HYDRATION_PATTERN =
  /(hydration failed|text content does not match|did not match server-rendered|hydration mismatch|minified react error #(418|423|425))/i;

export function isHydrationError(text: string): boolean {
  return HYDRATION_PATTERN.test(text);
}

export function detectBotInterstitial(
  status: number,
  title: string,
  bodySample: string
): { blocked: boolean; reason?: string } {
  const combined = `${title}\n${bodySample}`.toLowerCase();

  if (
    combined.includes('just a moment...') &&
    (combined.includes('cloudflare') || combined.includes('cf-browser-verification'))
  ) {
    return { blocked: true, reason: 'Cloudflare browser challenge detected.' };
  }
  if (combined.includes('challenges.cloudflare.com/turnstile') || combined.includes('cf-turnstile')) {
    return { blocked: true, reason: 'Cloudflare Turnstile challenge detected.' };
  }
  if (combined.includes('g-recaptcha') && status >= 400) {
    return { blocked: true, reason: 'reCAPTCHA gate detected.' };
  }
  if (combined.includes('hcaptcha') && status >= 400) {
    return { blocked: true, reason: 'hCaptcha gate detected.' };
  }
  if (status === 403 && (combined.includes('access denied') || combined.includes('verify you are human'))) {
    return { blocked: true, reason: 'HTTP 403 anti-bot challenge detected.' };
  }
  if (status === 429) {
    return { blocked: true, reason: 'HTTP 429 rate limit encountered.' };
  }

  return { blocked: false };
}

export function auditSecurityHeaders(
  headers: Record<string, string>,
  isHttps: boolean
): HeaderFinding[] {
  const lower = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
  );
  const findings: HeaderFinding[] = [];

  if (isHttps && !lower['strict-transport-security']) {
    findings.push({
      header: 'Strict-Transport-Security',
      present: false,
      severity: 'warning',
      message: 'Missing HSTS header on HTTPS response.',
    });
  }
  if (!lower['content-security-policy']) {
    findings.push({
      header: 'Content-Security-Policy',
      present: false,
      severity: 'warning',
      message: 'Missing Content-Security-Policy (CSP) header.',
    });
  }
  const csp = lower['content-security-policy'] ?? '';
  if (!lower['x-frame-options'] && !csp.toLowerCase().includes('frame-ancestors')) {
    findings.push({
      header: 'X-Frame-Options',
      present: false,
      severity: 'polish',
      message: 'Missing X-Frame-Options or CSP frame-ancestors clickjacking protection.',
    });
  }
  if (!lower['x-content-type-options']) {
    findings.push({
      header: 'X-Content-Type-Options',
      present: false,
      severity: 'polish',
      message: 'Missing X-Content-Type-Options: nosniff header.',
    });
  }
  if (!lower['referrer-policy']) {
    findings.push({
      header: 'Referrer-Policy',
      present: false,
      severity: 'polish',
      message: 'Missing Referrer-Policy header.',
    });
  }

  return findings;
}

const SECRET_RULES: Array<{
  rule: string;
  regex: RegExp;
  classification: SecretFinding['classification'];
}> = [
  { rule: 'Stripe Live Secret Key', regex: /\bsk_live_[A-Za-z0-9]{16,}\b/g, classification: 'private_secret' },
  { rule: 'AWS Access Key ID', regex: /\bAKIA[0-9A-Z]{16}\b/g, classification: 'private_secret' },
  { rule: 'GitHub Personal Token', regex: /\bghp_[A-Za-z0-9]{20,}\b/g, classification: 'private_secret' },
  { rule: 'Slack Bot Token', regex: /\bxoxb-[0-9A-Za-z-]{20,}\b/g, classification: 'private_secret' },
  { rule: 'OpenAI/Anthropic-style Secret Key', regex: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{24,}\b/g, classification: 'private_secret' },
  { rule: 'Stripe Publishable Key (Expected Public)', regex: /\bpk_(?:live|test)_[A-Za-z0-9]{16,}\b/g, classification: 'public_client_key' },
];

function redactPreview(value: string): string {
  if (value.length <= 10) return '***';
  return `${value.slice(0, 7)}...${value.slice(-3)}`;
}

export function scanClientSecrets(sourceText: string): SecretFinding[] {
  const seen = new Set<string>();
  const findings: SecretFinding[] = [];
  for (const r of SECRET_RULES) {
    r.regex.lastIndex = 0;
    const matches = sourceText.match(r.regex);
    if (!matches) continue;
    for (const m of matches) {
      const key = `${r.rule}:${m.slice(0, 12)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      findings.push({
        rule: r.rule,
        classification: r.classification,
        preview: redactPreview(m),
      });
    }
  }
  return findings;
}
