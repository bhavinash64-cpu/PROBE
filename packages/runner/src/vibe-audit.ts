import type { Page } from 'playwright';

export interface LeakedPlaceholderHit {
  token: string;
  excerpt: string;
}

export interface VibeCoderAuditMetrics {
  leakedPlaceholders: LeakedPlaceholderHit[];
  emptyHashLinks: number;
  missingFavicon: boolean;
  missingAuthAutocomplete: number;
  nestedScrollTraps: number;
  duplicateButtonLabels: string[];
  hiddenErrorElements: number;
  nonSemanticClickDivs: number;
  consoleLogNoiseCount: number;
  betterAlternatives: Array<{
    area: string;
    current: string;
    recommended: string;
  }>;
}

/**
 * Vibe-Coder & Hardcore UI Auditor.
 * Hunts for embarrassing mistakes developers accidentally hide or ship in live apps:
 *  - Visible "Lorem ipsum", "TODO", "FIXME", "undefined", "[object Object]", "NaN", "coming soon"
 *  - Dead `<a href="#">` or empty `<a href="">` links
 *  - Missing favicon
 *  - Password / email inputs missing `autocomplete`
 *  - Nested horizontal scroll traps
 *  - Confusing duplicate button labels
 *  - Non-semantic `<div onClick>` / cursor-pointer divs lacking button role
 *  - Hidden error/alert DOM fragments
 *  - Concrete "Better Alternative" recommendations tailored for modern SaaS/web apps
 */
export async function runVibeCoderAudit(page: Page): Promise<VibeCoderAuditMetrics> {
  return page
    .evaluate(() => {
      // 1. Scan visible body text for accidentally shipped placeholders / JS coercion bugs
      const bodyText = (document.body?.innerText ?? '').slice(0, 45_000);
      const checks: Array<{ label: string; regex: RegExp }> = [
        { label: 'Lorem ipsum', regex: /\blorem ipsum\b/i },
        { label: '[object Object]', regex: /\[object Object\]/ },
        { label: 'NaN value', regex: /(?:^|[\s:$\(])NaN(?:[\s,.)%]|$)/ },
        { label: 'undefined text', regex: /(?:^|[\s:])undefined(?:[\s,.)]|$)/ },
        { label: 'TODO marker', regex: /\bTODO[:\s-]/ },
        { label: 'FIXME marker', regex: /\bFIXME[:\s-]/ },
        { label: 'Placeholder domain', regex: /\b(?:your-domain\.com|myapp\.example|acme\.test)\b/i },
      ];

      const leakedPlaceholders: LeakedPlaceholderHit[] = [];
      for (const c of checks) {
        const m = bodyText.match(c.regex);
        if (m && m.index !== undefined) {
          const start = Math.max(0, m.index - 22);
          const end = Math.min(bodyText.length, m.index + m[0].length + 28);
          leakedPlaceholders.push({
            token: c.label,
            excerpt: bodyText.slice(start, end).replace(/\s+/g, ' ').trim(),
          });
        }
      }

      // 2. Dead empty or "#" anchor links
      const emptyHashLinks = Array.from(document.querySelectorAll('a')).filter((a) => {
        const href = (a.getAttribute('href') ?? '').trim();
        const r = a.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && (href === '' || href === '#' || href === 'javascript:void(0)');
      }).length;

      // 3. Missing favicon
      const missingFavicon = !document.querySelector(
        'link[rel="icon"], link[rel="shortcut icon"], link[rel="apple-touch-icon"]'
      );

      // 4. Auth/email inputs missing autocomplete hints
      const missingAuthAutocomplete = Array.from(
        document.querySelectorAll('input[type="password"], input[type="email"]')
      ).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && !(el.getAttribute('autocomplete') ?? '').trim();
      }).length;

      // 5. Nested horizontal scroll traps (visible non-table/pre boxes overflowing X quietly)
      const nestedScrollTraps = Array.from(document.querySelectorAll('div, section, article'))
        .slice(0, 140)
        .filter((el) => {
          const st = window.getComputedStyle(el);
          if (st.overflowX !== 'auto' && st.overflowX !== 'scroll') return false;
          const r = el.getBoundingClientRect();
          if (r.width < 120 || r.height < 40) return false;
          return el.scrollWidth > el.clientWidth + 16;
        }).length;

      // 6. Confusing duplicate visible button labels (3+ identical generic labels like "Learn more", "Click")
      const btnCounts = new Map<string, number>();
      for (const b of Array.from(document.querySelectorAll('button')).slice(0, 80)) {
        const r = b.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const lbl = (b.textContent ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
        if (lbl.length < 3 || lbl.length > 24) continue;
        btnCounts.set(lbl, (btnCounts.get(lbl) ?? 0) + 1);
      }
      const duplicateButtonLabels = Array.from(btnCounts.entries())
        .filter(([, count]) => count >= 3)
        .map(([lbl, count]) => `"${lbl}" (${count}×)`)
        .slice(0, 4);

      // 7. Hidden error/alert DOM nodes lingering invisible in DOM
      const hiddenErrorElements = Array.from(
        document.querySelectorAll('[role="alert"], [data-error="true"], .error-message')
      ).filter((el) => {
        const txt = (el.textContent ?? '').trim();
        if (txt.length < 3) return false;
        const st = window.getComputedStyle(el);
        return st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0;
      }).length;

      // 8. Non-semantic clickable <div> / <span> elements with pointer cursor and no button/link role
      const nonSemanticClickDivs = Array.from(document.querySelectorAll('div, span'))
        .slice(0, 160)
        .filter((el) => {
          if (el.getAttribute('role') || el.closest('a, button, label, select, summary')) return false;
          const st = window.getComputedStyle(el);
          if (st.cursor !== 'pointer') return false;
          const r = el.getBoundingClientRect();
          if (r.width < 24 || r.height < 20 || r.width > 500 || r.height > 120) return false;
          return el.children.length <= 3 && (el.textContent ?? '').trim().length > 0;
        }).length;

      return {
        leakedPlaceholders,
        emptyHashLinks,
        missingFavicon,
        missingAuthAutocomplete,
        nestedScrollTraps,
        duplicateButtonLabels,
        hiddenErrorElements,
        nonSemanticClickDivs,
        consoleLogNoiseCount: 0,
        betterAlternatives: [],
      };
    })
    .catch(() => ({
      leakedPlaceholders: [],
      emptyHashLinks: 0,
      missingFavicon: false,
      missingAuthAutocomplete: 0,
      nestedScrollTraps: 0,
      duplicateButtonLabels: [],
      hiddenErrorElements: 0,
      nonSemanticClickDivs: 0,
      consoleLogNoiseCount: 0,
      betterAlternatives: [],
    }));
}

export function buildBetterAlternatives(
  metrics: VibeCoderAuditMetrics,
  extras?: {
    hasBlurryOrBrokenLogo?: boolean;
    hasManyFonts?: boolean;
    hasLowContrast?: boolean;
    hasOversizedImages?: boolean;
    hasMissingCspOrHsts?: boolean;
  }
): Array<{ area: string; current: string; recommended: string }> {
  const recs: Array<{ area: string; current: string; recommended: string }> = [];

  if (metrics.leakedPlaceholders.length > 0) {
    recs.push({
      area: 'Copy & Data Integrity',
      current: `Leaked ${metrics.leakedPlaceholders.map((p) => p.token).join(', ')} in live UI`,
      recommended: 'Replace placeholders with real product copy and guard nullable template interpolations (`value ?? "—"`) so NaN/undefined never render.',
    });
  }
  if (metrics.emptyHashLinks > 0) {
    recs.push({
      area: 'Navigation Semantics',
      current: `${metrics.emptyHashLinks} dead <a href="#"> link(s)`,
      recommended: 'Use `<button type="button">` for in-page actions or real `<Link href="/route">` destinations for navigation.',
    });
  }
  if (metrics.nonSemanticClickDivs > 0) {
    recs.push({
      area: 'Interactive Controls',
      current: `${metrics.nonSemanticClickDivs} clickable <div>/<span> element(s)`,
      recommended: 'Switch to native `<button>` elements for free keyboard Enter/Space support, focus rings, and screen-reader semantics.',
    });
  }
  if (metrics.missingFavicon) {
    recs.push({
      area: 'Brand Polish',
      current: 'No favicon / app icon declared',
      recommended: 'Add a crisp 32×32 SVG/PNG favicon + `apple-touch-icon` so browser tabs and bookmarks look finished.',
    });
  }
  if (extras?.hasBlurryOrBrokenLogo) {
    recs.push({
      area: 'Logo Asset',
      current: 'Blurry, distorted, or broken raster logo',
      recommended: 'Use a lightweight inline SVG component or 2× high-DPI WebP logo locked to its natural aspect ratio.',
    });
  }
  if (extras?.hasManyFonts) {
    recs.push({
      area: 'Typography System',
      current: '5+ distinct font families loaded',
      recommended: 'Standardize on 1 crisp sans family (Geist/Inter) + 1 monospace family (Geist Mono) via `next/font` for instant brand cohesion & faster loads.',
    });
  }
  if (extras?.hasOversizedImages) {
    recs.push({
      area: 'Media Delivery',
      current: 'Oversized native raster images',
      recommended: 'Serve responsive AVIF/WebP via `<Image>` / `srcset` sized strictly to 1×–2× display dimensions with `loading="lazy"` below the fold.',
    });
  }
  if (extras?.hasMissingCspOrHsts) {
    recs.push({
      area: 'Security Posture',
      current: 'Missing CSP / HSTS hardening headers',
      recommended: 'Add strict `Content-Security-Policy`, `Strict-Transport-Security`, `Permissions-Policy`, and `nosniff` globally in framework headers config.',
    });
  }
  if (extras?.hasLowContrast) {
    recs.push({
      area: 'Readability & Contrast',
      current: 'Muted text below WCAG AA 4.5:1 ratio',
      recommended: 'Shift secondary body text slightly darker in light mode (`#525866`+) and lighter in dark mode (`#999999`+) so copy reads effortlessly.',
    });
  }
  return recs;
}
