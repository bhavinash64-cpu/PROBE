import { describe, expect, it } from 'vitest';
import {
  auditSecurityHeaders,
  detectBotInterstitial,
  isBackgroundPrefetch,
  isDestructiveLabel,
  isHydrationError,
  isSkippedCrawlUrl,
  scanClientSecrets,
} from './detectors.js';

describe('@probe/runner detectors', () => {
  it('blocks destructive Safe Mode action labels', () => {
    expect(isDestructiveLabel('Delete account')).toBe(true);
    expect(isDestructiveLabel('Pay $49 now')).toBe(true);
    expect(isDestructiveLabel('Checkout')).toBe(true);
    expect(isDestructiveLabel('Log out')).toBe(true);
    expect(isDestructiveLabel('View Pricing')).toBe(false);
    expect(isDestructiveLabel('Open Docs')).toBe(false);
  });

  it('detects React/Next hydration errors', () => {
    expect(isHydrationError('Hydration failed because the initial UI does not match')).toBe(true);
    expect(isHydrationError('Minified React error #418')).toBe(true);
    expect(isHydrationError('Loaded user preferences')).toBe(false);
  });

  it('detects bot/CAPTCHA interstitials without attempting bypass', () => {
    expect(detectBotInterstitial(403, 'Just a moment...', 'Cloudflare Turnstile').blocked).toBe(true);
    expect(detectBotInterstitial(429, 'Too Many Requests', '').blocked).toBe(true);
    expect(detectBotInterstitial(200, 'My SaaS App', 'Welcome to our dashboard').blocked).toBe(false);
  });

  it('audits missing passive security headers', () => {
    const missing = auditSecurityHeaders({}, true);
    expect(missing.map((f) => f.header)).toContain('Strict-Transport-Security');
    expect(missing.map((f) => f.header)).toContain('Content-Security-Policy');
    expect(missing.map((f) => f.header)).toContain('X-Content-Type-Options');

    const ok = auditSecurityHeaders(
      {
        'strict-transport-security': 'max-age=63072000',
        'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
        'permissions-policy': 'camera=(), microphone=(), geolocation=()',
        'cross-origin-opener-policy': 'same-origin',
      },
      true
    );
    expect(ok).toHaveLength(0);

    const weak = auditSecurityHeaders(
      {
        'strict-transport-security': 'max-age=63072000',
        'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-eval'; frame-ancestors 'none'",
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'strict-origin-when-cross-origin',
        'permissions-policy': 'camera=()',
        'cross-origin-opener-policy': 'same-origin',
      },
      true
    );
    expect(weak.map((f) => f.header)).toContain('Content-Security-Policy (Weak)');
  });

  it('distinguishes private secrets from expected public client keys', () => {
    const sample = 'const a = "sk_live_51AbCdEfGhIjKlMnOpQrSt"; const b = "pk_live_51AbCdEfGhIjKlMnOpQrSt";';
    const findings = scanClientSecrets(sample);
    const priv = findings.find((f) => f.classification === 'private_secret');
    const pub = findings.find((f) => f.classification === 'public_client_key');
    expect(priv).toBeDefined();
    expect(priv?.preview).not.toContain('AbCdEfGhIjKlMnOpQrSt'); // redacted
    expect(pub).toBeDefined();
  });

  it('filters crawl links safely within origin and skips destructive or external routes', () => {
    expect(isSkippedCrawlUrl('/pricing', 'https://app.example.com')).toBe('https://app.example.com/pricing');
    expect(isSkippedCrawlUrl('/logout', 'https://app.example.com')).toBeNull();
    expect(isSkippedCrawlUrl('https://evil.com/phish', 'https://app.example.com')).toBeNull();
    expect(isSkippedCrawlUrl('#section', 'https://app.example.com')).toBeNull();
    expect(isSkippedCrawlUrl('mailto:hi@example.com', 'https://app.example.com')).toBeNull();
  });

  it('ignores framework background link prefetches when detecting slow API calls', () => {
    expect(isBackgroundPrefetch('http://localhost:3000/app/cli?_rsc=1abc2d')).toBe(true);
    expect(isBackgroundPrefetch('http://localhost:3000/pricing', { 'next-router-prefetch': '1' })).toBe(true);
    expect(isBackgroundPrefetch('http://localhost:3000/api/runs', {})).toBe(false);
  });
});
