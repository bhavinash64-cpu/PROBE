import type { Page } from 'playwright';

export type SiteArchetype =
  | 'video_search_platform'
  | 'search_directory'
  | 'ecommerce_store'
  | 'docs_knowledge'
  | 'social_community'
  | 'saas_marketing'
  | 'web_app_dashboard'
  | 'portfolio_creative'
  | 'auth_gate'
  | 'generic_web';

export interface SiteIntelligenceProfile {
  archetype: SiteArchetype;
  label: string;
  purpose: string;
  confidence: number;
  signals: string[];
  playbookSteps: string[];
  emptyInitialReason?: string;
  searchTriggered: boolean;
  searchQuery?: string;
  searchResultCount?: number;
}

interface DomProbeSnapshot {
  url: string;
  hostname: string;
  title: string;
  description: string;
  h1Text: string;
  bodyTextLen: number;
  linkCount: number;
  imgCount: number;
  videoCount: number;
  buttonCount: number;
  searchInputFound: boolean;
  searchPlaceholder: string;
  passwordInputFound: boolean;
  priceMentions: number;
  cartMentions: number;
  docsSignals: number;
  dashboardSignals: number;
  socialSignals: number;
  marketingSignals: number;
  portfolioSignals: number;
}

const ARCHETYPE_INFO: Record<
  SiteArchetype,
  { label: string; purpose: string; defaultPlan: string[]; defaultQuery?: string }
> = {
  video_search_platform: {
    label: 'Video & Search Platform',
    purpose: 'Stream/discover video media; home views are frequently empty or generic until a search query is entered.',
    defaultPlan: [
      'Detect primary search input and run safe query ("music" / "demo")',
      'Wait for result cards & video thumbnails to hydrate',
      'Verify logo sizing, thumbnail aspect ratios & text readability',
      'Check desktop, tablet & mobile horizontal overflow and tap targets',
    ],
    defaultQuery: 'lofi music',
  },
  search_directory: {
    label: 'Search & Directory Engine',
    purpose: 'Information discovery platform whose core UX lives behind submitting a search query.',
    defaultPlan: [
      'Submit safe probe query into primary search box',
      'Verify results render cleanly with clickable titles & clear typography',
      'Check contrast, mobile zoom-trap input font size (>=16px), and pagination',
    ],
    defaultQuery: 'typescript',
  },
  ecommerce_store: {
    label: 'E-Commerce Storefront',
    purpose: 'Browse products, inspect pricing & variants, and safely navigate to product details without purchasing.',
    defaultPlan: [
      'Verify brand logo clarity, product image aspect ratios & pricing readability',
      'Check CTA contrast, mobile tap target sizes, and sticky bottom bars',
      'Never trigger cart checkout, payment, or order submission in Safe Mode',
    ],
  },
  docs_knowledge: {
    label: 'Docs & Knowledge Base',
    purpose: 'Technical documentation centered on fast reading, search navigation, and code examples.',
    defaultPlan: [
      'Inspect heading scale (H1 > H2 > H3), body measure (<=95ch) & code block overflow',
      'Verify search bar / command palette trigger responsiveness',
      'Audit internal doc links for broken 404 routes',
    ],
  },
  social_community: {
    label: 'Social & Community Feed',
    purpose: 'User-generated posts, discussions, and threaded navigation.',
    defaultPlan: [
      'Audit feed density, card spacing, avatar/logo sizing & text hierarchy',
      'Verify interactive tabs/links without mutating posts, votes, or accounts',
      'Check mobile responsiveness and long-thread overflow',
    ],
  },
  saas_marketing: {
    label: 'SaaS Marketing & Landing Site',
    purpose: 'Explain product value clearly above the fold and convert visitors to sign up or explore.',
    defaultPlan: [
      'Verify hero H1 sizing, headline-to-body ratio, logo clarity & primary CTA contrast',
      'Audit responsive wrapping across 1440px, 768px & 390px viewports',
      'Inspect pricing/feature tables, broken assets, and social OG metadata',
    ],
  },
  web_app_dashboard: {
    label: 'Web App / Dashboard Workspace',
    purpose: 'Interactive application workspace featuring navigation chrome, controls, tables, and live state.',
    defaultPlan: [
      'Check sidebar/topbar chrome, interactive control response & console errors',
      'Inspect unlabeled inputs, duplicate DOM IDs, stuck spinners & heap/DOM deltas',
      'Verify mobile drawer ergonomics and touch targets',
    ],
  },
  portfolio_creative: {
    label: 'Portfolio / Creative Showcase',
    purpose: 'Showcase projects and visual craft with crisp media, typography, and fast scrolling.',
    defaultPlan: [
      'Verify image aspect distortion, oversized raster bundles & custom font count',
      'Check scroll smoothness, hero contrast & mobile menu usability',
    ],
  },
  auth_gate: {
    label: 'Authentication Gate',
    purpose: 'Protected entry screen requiring sign-in before revealing workspace content.',
    defaultPlan: [
      'Never attempt credential brute-force or auth bypass',
      'Audit form label associations, input font size (>=16px mobile), and button clarity',
      'Flag protected content as gated rather than missing/broken',
    ],
  },
  generic_web: {
    label: 'General Web Application',
    purpose: 'Standard web experience evaluated across reliability, UI craft, typography, and performance.',
    defaultPlan: [
      'Verify logo, typography scale, contrast & responsive layout across 3 viewports',
      'Exercise safe interactive controls and capture console/network failures',
    ],
  },
};

export async function collectDomProbeSnapshot(page: Page): Promise<DomProbeSnapshot> {
  return page
    .evaluate(() => {
      const url = window.location.href;
      const hostname = window.location.hostname.toLowerCase();
      const title = document.title || '';
      const descEl = document.querySelector('meta[name="description"]');
      const description = descEl?.getAttribute('content') ?? '';
      const h1Text = (document.querySelector('h1')?.textContent ?? '').trim().slice(0, 120);
      const bodyText = (document.body?.innerText ?? '').trim();
      const lower = `${title} ${description} ${h1Text} ${bodyText.slice(0, 2200)}`.toLowerCase();

      const searchEl = document.querySelector(
        'input[type="search"], input[name*="search" i], input[name="q"], input[placeholder*="search" i], input[aria-label*="search" i], [role="search"] input'
      ) as HTMLInputElement | null;

      const countRe = (re: RegExp) => (lower.match(re) ?? []).length;

      return {
        url,
        hostname,
        title,
        description,
        h1Text,
        bodyTextLen: bodyText.length,
        linkCount: document.querySelectorAll('a[href]').length,
        imgCount: document.querySelectorAll('img').length,
        videoCount: document.querySelectorAll('video, iframe[src*="youtube"], iframe[src*="vimeo"]').length,
        buttonCount: document.querySelectorAll('button, [role="button"]').length,
        searchInputFound: Boolean(searchEl),
        searchPlaceholder: searchEl?.getAttribute('placeholder') ?? searchEl?.getAttribute('aria-label') ?? '',
        passwordInputFound: Boolean(document.querySelector('input[type="password"]')),
        priceMentions: countRe(/[$€£₹]\s?\d+(?:[.,]\d{2})?/g),
        cartMentions: countRe(/\b(add to cart|add to bag|buy now|shopping cart|checkout|wishlist)\b/g),
        docsSignals: countRe(/\b(documentation|getting started|api reference|quickstart|installation|changelog|sdk|cli)\b/g) + document.querySelectorAll('pre code').length,
        dashboardSignals: countRe(/\b(dashboard|workspace|settings|analytics|billing|quotas|projects|overview|history|new scan|target bay)\b/g),
        socialSignals: countRe(/\b(comments|upvote|followers|following|thread|reply|trending|feed|community|subscribe)\b/g),
        marketingSignals: countRe(/\b(pricing|get started|book a demo|trusted by|features|testimonials|start free|sign up free|pre-flight)\b/g),
        portfolioSignals: countRe(/\b(case study|selected work|resume|cv|my work|about me|designer|developer portfolio)\b/g),
      };
    })
    .catch(() => ({
      url: page.url(),
      hostname: '',
      title: '',
      description: '',
      h1Text: '',
      bodyTextLen: 0,
      linkCount: 0,
      imgCount: 0,
      videoCount: 0,
      buttonCount: 0,
      searchInputFound: false,
      searchPlaceholder: '',
      passwordInputFound: false,
      priceMentions: 0,
      cartMentions: 0,
      docsSignals: 0,
      dashboardSignals: 0,
      socialSignals: 0,
      marketingSignals: 0,
      portfolioSignals: 0,
    }));
}

export async function classifySiteIntent(page: Page): Promise<SiteIntelligenceProfile> {
  const s = await collectDomProbeSnapshot(page);
  const signals: string[] = [];
  let archetype: SiteArchetype = 'generic_web';
  let confidence = 0.6;
  let emptyInitialReason: string | undefined;

  if (/(?:consent\.youtube\.com|consent\.google\.com)/i.test(s.hostname)) {
    archetype = 'auth_gate';
    confidence = 0.96;
    signals.push(`Consent interstitial host (${s.hostname})`);
    emptyInitialReason =
      'Redirected to a regional cookie/consent gate — Probe respects consent walls and does not auto-accept or bypass them.';
  } else if (/(?:youtube\.com|vimeo\.com|twitch\.tv|dailymotion\.com|tiktok\.com)/i.test(s.hostname)) {
    archetype = 'video_search_platform';
    confidence = 0.96;
    signals.push(`Matched video platform host (${s.hostname})`);
    if (s.bodyTextLen < 400 || s.searchInputFound) {
      emptyInitialReason =
        'Video discovery feeds often appear sparse or unpersonalized in headless sessions until a search query is entered.';
    }
  } else if (s.passwordInputFound && s.bodyTextLen < 900 && !s.cartMentions && !s.docsSignals) {
    archetype = 'auth_gate';
    confidence = 0.92;
    signals.push('Password input detected with minimal public body text');
    emptyInitialReason =
      'Application content sits behind authentication — Probe audits the public login UX without attempting to bypass auth.';
  } else if (s.videoCount >= 1 && s.searchInputFound) {
    archetype = 'video_search_platform';
    confidence = 0.84;
    signals.push('Embedded video media + search bar detected');
  } else if (s.cartMentions >= 2 || (s.priceMentions >= 3 && s.imgCount >= 4)) {
    archetype = 'ecommerce_store';
    confidence = 0.88;
    signals.push(`Storefront cues (${s.cartMentions} cart, ${s.priceMentions} prices, ${s.imgCount} imgs)`);
  } else if (s.docsSignals >= 4 || /docs\./i.test(s.hostname)) {
    archetype = 'docs_knowledge';
    confidence = 0.9;
    signals.push(`Docs cues (${s.docsSignals} doc/code signals)`);
  } else if (s.searchInputFound && s.bodyTextLen < 350 && s.linkCount < 25) {
    archetype = 'search_directory';
    confidence = 0.86;
    signals.push('Search-first minimal landing screen');
    emptyInitialReason =
      'Minimal initial screen — content is intentionally revealed only after submitting a search query.';
  } else if (/(?:github\.com|gitlab\.com|bitbucket\.org|npmjs\.com|news\.ycombinator\.com|reddit\.com|stackoverflow\.com|x\.com)/i.test(s.hostname) || s.socialSignals >= 5) {
    archetype = 'social_community';
    confidence = 0.88;
    signals.push(`Developer/community platform host or feed cues (${s.socialSignals} signals)`);
  } else if (s.dashboardSignals >= 4) {
    archetype = 'web_app_dashboard';
    confidence = 0.85;
    signals.push(`App workspace cues (${s.dashboardSignals} signals)`);
  } else if (s.portfolioSignals >= 2) {
    archetype = 'portfolio_creative';
    confidence = 0.8;
    signals.push(`Portfolio cues (${s.portfolioSignals} signals)`);
  } else if (s.marketingSignals >= 2) {
    archetype = 'saas_marketing';
    confidence = 0.82;
    signals.push(`Landing/marketing cues (${s.marketingSignals} signals)`);
  }

  if (s.searchInputFound) {
    signals.push(`Search box found${s.searchPlaceholder ? ` ("${s.searchPlaceholder.slice(0, 28)}")` : ''}`);
  }
  if (!emptyInitialReason && s.bodyTextLen < 220 && archetype !== 'auth_gate' && s.searchInputFound) {
    emptyInitialReason = 'Sparse initial content with an active search input — running a safe search probe to reveal core UI.';
  }

  const info = ARCHETYPE_INFO[archetype];
  return {
    archetype,
    label: info.label,
    purpose: info.purpose,
    confidence,
    signals,
    playbookSteps: info.defaultPlan,
    ...(emptyInitialReason ? { emptyInitialReason } : {}),
    searchTriggered: false,
  };
}

/**
 * Executes safe, non-destructive site-specific pre-plans.
 * For example, on YouTube or search-first directories where the initial screen is blank/generic,
 * Probe types a harmless query, presses Enter, and lets subsequent visual/layout/error checks inspect real results.
 */
export async function executeSitePlaybook(
  page: Page,
  profile: SiteIntelligenceProfile
): Promise<SiteIntelligenceProfile> {
  if (
    profile.archetype !== 'video_search_platform' &&
    profile.archetype !== 'search_directory' &&
    !profile.emptyInitialReason
  ) {
    return profile;
  }

  const query = ARCHETYPE_INFO[profile.archetype].defaultQuery ?? 'demo';
  try {
    const searchLocator = page
      .locator(
        'input[type="search"], input[name="search_query"], input[name="q"], input[placeholder*="search" i], input[aria-label*="search" i]'
      )
      .first();
    const visible = await searchLocator.isVisible({ timeout: 2_500 }).catch(() => false);
    if (!visible) return profile;

    const beforeLen = await page.evaluate(() => (document.body?.innerText ?? '').length).catch(() => 0);
    await searchLocator.click({ timeout: 2_500 }).catch(() => {});
    await searchLocator.fill(query, { timeout: 2_500 }).catch(() => {});
    await page.keyboard.press('Enter').catch(() => {});
    await page.waitForLoadState('domcontentloaded', { timeout: 6_000 }).catch(() => {});
    await page.waitForTimeout(1_400);

    const resultStats = await page
      .evaluate(() => ({
        textLen: (document.body?.innerText ?? '').length,
        cards: document.querySelectorAll('article, [role="article"], ytd-video-renderer, ytd-rich-item-renderer, li a[href]').length,
      }))
      .catch(() => ({ textLen: beforeLen, cards: 0 }));

    return {
      ...profile,
      searchTriggered: resultStats.textLen !== beforeLen || resultStats.cards > 4,
      searchQuery: query,
      searchResultCount: resultStats.cards,
    };
  } catch {
    return profile;
  }
}
