import { describe, expect, it } from 'vitest';
import {
  isPrivateOrReservedIp,
  resolveAndValidateTargetUrl,
  validateTargetUrl,
} from './url-guard.js';

describe('validateTargetUrl (SSRF & protocol safety)', () => {
  it('accepts valid public https URLs and normalizes bare domains', () => {
    const a = validateTargetUrl('https://example.com/pricing#top');
    expect(a.ok).toBe(true);
    if (a.ok) expect(a.url).toBe('https://example.com/pricing');

    const b = validateTargetUrl('example.com');
    expect(b.ok).toBe(true);
    if (b.ok) expect(b.url).toBe('https://example.com/');
  });

  it('rejects non-HTTP(S) schemes', () => {
    for (const url of ['file:///etc/passwd', 'ftp://example.com', 'javascript:alert(1)', 'data:text/html,hi']) {
      const res = validateTargetUrl(url);
      expect(res.ok).toBe(false);
    }
  });

  it('blocks localhost in safe_cloud mode but allows in local_dev mode', () => {
    const cloud = validateTargetUrl('http://localhost:3000', 'safe_cloud');
    expect(cloud.ok).toBe(false);
    if (!cloud.ok) expect(cloud.code).toBe('LOCALHOST_REQUIRES_CLI');

    const local = validateTargetUrl('http://localhost:3000', 'local_dev');
    expect(local.ok).toBe(true);
    if (local.ok) expect(local.isLocalhost).toBe(true);
  });

  it('blocks RFC1918, loopback, link-local, CGNAT, and metadata endpoints', () => {
    const blocked = [
      'http://127.0.0.1:8080',
      'http://10.0.0.1',
      'http://172.16.5.4',
      'http://192.168.1.1',
      'http://169.254.169.254/latest/meta-data/',
      'http://100.64.0.1',
      'http://[::1]:3000',
      'http://[fc00::1]',
      'http://[fe80::1]',
      'http://metadata.google.internal',
    ];
    for (const url of blocked) {
      const res = validateTargetUrl(url, 'safe_cloud');
      expect(res.ok, `Expected blocked: ${url}`).toBe(false);
    }
  });

  it('always blocks cloud metadata even in local_dev mode', () => {
    const res = validateTargetUrl('http://169.254.169.254/latest/meta-data/', 'local_dev');
    expect(res.ok).toBe(false);
    if (!res.ok) expect(res.code).toBe('SSRF_BLOCKED');
  });

  it('rejects embedded URL credentials', () => {
    const res = validateTargetUrl('https://user:pass@example.com');
    expect(res.ok).toBe(false);
  });

  it('allows public IPv4 addresses', () => {
    expect(isPrivateOrReservedIp('93.184.216.34')).toBe(false);
    expect(isPrivateOrReservedIp('172.32.0.1')).toBe(false);
    expect(isPrivateOrReservedIp('172.16.0.1')).toBe(true);
  });

  it('blocks DNS rebinding resolving a public-looking hostname to private or metadata IPs', async () => {
    const blocked = await resolveAndValidateTargetUrl(
      'https://rebind.attacker.example/',
      'safe_cloud',
      async () => ['169.254.169.254']
    );
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.code).toBe('SSRF_BLOCKED');

    const loopback = await resolveAndValidateTargetUrl(
      'https://local.attacker.example/',
      'safe_cloud',
      async () => ['93.184.216.34', '127.0.0.1']
    );
    expect(loopback.ok).toBe(false);

    const safe = await resolveAndValidateTargetUrl(
      'https://example.com/',
      'safe_cloud',
      async () => ['93.184.216.34']
    );
    expect(safe.ok).toBe(true);
  });
});
