/**
 * DEMONSTRATION DATA — not production data.
 *
 * Everything in this file is invented sample content for the prototype. Only
 * `api.ts` imports it. When the real Probe backend is connected, replace the
 * bodies in `api.ts` and delete this file; no component reads it directly.
 */
import { CATEGORIES, CATEGORY_FLAG, SEVERITIES } from "./constants";
import type {
  CategoryKey,
  CategoryResult,
  CheckStatus,
  Device,
  Finding,
  Project,
  ScanReport,
  ScanStatus,
  ScanSummary,
  SeverityCounts,
} from "./types";

type FindingTemplate = Omit<Finding, "affectedUrl"> & { path: string };

function buildFindings(origin: string): Finding[] {
  const t: FindingTemplate[] = [
    {
      id: "f1",
      title: "Checkout crashes with an unhandled TypeError",
      severity: "critical",
      confidence: 98,
      kind: "confirmed",
      category: "reliability",
      devices: ["desktop", "mobile"],
      summary: "The checkout page throws before rendering when the cart has no shipping option.",
      explanation:
        "While loading /checkout, the page reads `shipping.rate.amount` before the shipping options request has resolved. The value is undefined, React unmounts the tree and the visitor sees a blank page.",
      plainLanguage:
        "The page tries to use a piece of data before it has arrived, so the whole checkout goes blank instead of showing a loading state.",
      impact: "Visitors who reach checkout before shipping loads cannot complete a purchase.",
      route: "/checkout",
      path: "/checkout",
      evidenceSummary: "Uncaught TypeError in console, blank viewport captured",
      evidence: [
        {
          type: "console",
          level: "error",
          lines: [
            "Uncaught TypeError: Cannot read properties of undefined (reading 'amount')",
            "    at OrderSummary (OrderSummary.tsx:42:31)",
            "    at renderWithHooks (react-dom.production.js:5512:18)",
            "The above error occurred in the <OrderSummary> component.",
          ],
        },
        { type: "screenshot", caption: "Checkout after the error", viewport: "desktop", issue: "crash" },
      ],
      recommendation:
        "Guard the shipping rate until the request resolves and render a loading or empty state. Wrap the order summary in an error boundary so one failure cannot blank the page.",
      fix: {
        label: "OrderSummary.tsx",
        code: "const amount = shipping?.rate?.amount;\nif (amount === undefined) return <OrderSummarySkeleton />;",
      },
    },
    {
      id: "f2",
      title: "Secret API key exposed in the client bundle",
      severity: "critical",
      confidence: 95,
      kind: "confirmed",
      category: "security",
      devices: ["desktop", "mobile"],
      summary: "A key with a secret prefix is shipped to every visitor inside the main script.",
      explanation:
        "The main JavaScript bundle contains a string matching the format of a secret payment key. Anything in a client bundle can be read by anyone who opens the site.",
      plainLanguage:
        "A password-like key that should stay on your server is being sent to every visitor's browser.",
      impact: "Anyone can copy the key and act on your account with the provider it belongs to.",
      route: "/",
      path: "/assets/index-4f2a91.js",
      evidenceSummary: "Pattern match on sk_live_… in main bundle (value redacted)",
      evidence: [
        {
          type: "code",
          label: "assets/index-4f2a91.js · line 1, col 48213",
          code: 'const client = createPayments("sk_live_••••••••••••••••••••4Qz");',
        },
      ],
      recommendation:
        "Rotate the key now, then move the call that uses it to a server endpoint. Only publishable keys belong in browser code.",
    },
    {
      id: "f3",
      title: "POST /api/cart returns 500 for an empty cart",
      severity: "high",
      confidence: 97,
      kind: "confirmed",
      category: "reliability",
      devices: ["desktop", "mobile"],
      summary: "Removing the last item triggers a server error instead of an empty cart.",
      explanation:
        "After the last line item is removed, the cart update request responds with HTTP 500. The interface keeps showing the removed item until the page is reloaded.",
      plainLanguage:
        "Emptying the cart makes the server fail, so the cart looks stuck with an item that is already gone.",
      impact: "Visitors see stale cart contents and may think the remove button is broken.",
      route: "/cart",
      path: "/api/cart",
      evidenceSummary: "POST /api/cart → 500 in 412 ms",
      evidence: [
        {
          type: "network",
          method: "POST",
          url: `${origin}/api/cart`,
          status: 500,
          durationMs: 412,
          size: "0.3 kB",
          note: 'Response body: {"error":"Cannot reduce of empty array with no initial value"}',
        },
      ],
      recommendation:
        "Give the totals reducer an initial value and return an empty cart with status 200 when no items remain.",
      fix: {
        label: "api/cart.ts",
        code: "const total = items.reduce((sum, item) => sum + item.price * item.qty, 0);",
      },
    },
    {
      id: "f4",
      title: "Largest Contentful Paint is 4.8 s on mobile",
      severity: "high",
      confidence: 92,
      kind: "confirmed",
      category: "performance",
      devices: ["mobile"],
      summary: "The home page's main image takes far longer than the 2.5 s target to appear.",
      explanation:
        "On the mobile profile, the hero image is the largest element and finishes painting at 4.8 s. It is a 2.4 MB PNG served at 2880 px wide and is not prioritised.",
      plainLanguage:
        "The big image at the top of your home page is much larger than phones need, so the page feels slow to load.",
      impact: "Slow first impressions on phones raise bounce rates and can lower search ranking.",
      route: "/",
      path: "/",
      evidenceSummary: "LCP 4.8 s (target ≤ 2.5 s), hero.png is 2.4 MB",
      evidence: [
        { type: "metric", name: "Largest Contentful Paint (mobile)", value: "4.8 s", target: "≤ 2.5 s" },
        {
          type: "network",
          method: "GET",
          url: `${origin}/images/hero.png`,
          status: 200,
          durationMs: 3120,
          size: "2.4 MB",
        },
      ],
      recommendation:
        "Serve the hero as AVIF or WebP at the sizes phones need, and mark it as high priority so the browser fetches it first.",
      fix: {
        label: "Hero.tsx",
        code: '<img src="/images/hero-960.avif"\n  srcSet="/images/hero-480.avif 480w, /images/hero-960.avif 960w"\n  sizes="100vw" fetchPriority="high" alt="…" />',
      },
    },
    {
      id: "f5",
      title: "Product page scrolls sideways at 390 px",
      severity: "high",
      confidence: 90,
      kind: "confirmed",
      category: "uiux",
      devices: ["mobile"],
      summary: "The specification table is wider than the phone viewport and pushes the page.",
      explanation:
        "At a 390 px viewport, the specifications table has a fixed width of 640 px. The document becomes 640 px wide and the whole page scrolls horizontally.",
      plainLanguage: "On phones, a table is too wide, so the whole page slides left and right.",
      impact: "Content and the buy button drift off screen for phone visitors.",
      route: "/products/[slug]",
      path: "/products/trail-jacket",
      evidenceSummary: "Document width 640 px in a 390 px viewport",
      evidence: [
        { type: "metric", name: "Document scroll width", value: "640 px", target: "≤ 390 px" },
        { type: "screenshot", caption: "Overflowing table on a phone", viewport: "mobile", issue: "overflow" },
      ],
      recommendation:
        "Let the table scroll inside its own container instead of forcing the page wider.",
      fix: { label: "SpecTable.tsx", code: '<div className="overflow-x-auto">\n  <table className="min-w-full">…</table>\n</div>' },
    },
    {
      id: "f6",
      title: "No Content-Security-Policy header",
      severity: "medium",
      confidence: 99,
      kind: "confirmed",
      category: "security",
      devices: ["desktop", "mobile"],
      summary: "Responses do not restrict which scripts and resources the page may load.",
      explanation:
        "None of the scanned HTML responses include a Content-Security-Policy header. Without one, an injected script has no browser-level restriction.",
      plainLanguage:
        "Your site doesn't tell browsers which scripts are allowed, which removes a safety net against injected code.",
      impact: "Raises the damage a cross-site scripting bug could cause.",
      route: "All pages",
      path: "/",
      evidenceSummary: "Header absent on 12 of 12 HTML responses",
      evidence: [
        {
          type: "code",
          label: "Response headers · GET /",
          code: "content-type: text/html; charset=utf-8\ncache-control: public, max-age=0\nx-frame-options: SAMEORIGIN\n# content-security-policy: (not present)",
        },
      ],
      recommendation:
        "Start with a report-only policy, review the reports, then enforce it.",
      fix: {
        label: "Response header",
        code: "Content-Security-Policy-Report-Only: default-src 'self'; img-src 'self' data: https:; script-src 'self'",
      },
    },
    {
      id: "f7",
      title: "14 images have no alternative text",
      severity: "medium",
      confidence: 99,
      kind: "confirmed",
      category: "seo_a11y",
      devices: ["desktop", "mobile"],
      summary: "Product thumbnails are announced as file names by screen readers.",
      explanation:
        "Fourteen <img> elements across the catalogue have no alt attribute. Screen readers fall back to reading the file name.",
      plainLanguage: "People who can't see the images get no description of your products.",
      impact: "Blocks screen-reader users from browsing products and weakens image search.",
      route: "/products",
      path: "/products",
      evidenceSummary: "14 <img> elements without alt on /products",
      evidence: [
        {
          type: "code",
          label: "/products · first match",
          code: '<img src="/images/p/trail-jacket-01.jpg" class="thumb">',
        },
      ],
      recommendation:
        "Describe each product image in its alt attribute. Use an empty alt for purely decorative images.",
      fix: { label: "ProductCard.tsx", code: "<img src={product.image} alt={product.name} />" },
    },
    {
      id: "f8",
      title: "Button text contrast is 3.1:1",
      severity: "medium",
      confidence: 94,
      kind: "confirmed",
      category: "uiux",
      devices: ["desktop", "mobile"],
      summary: "White text on the light-blue primary button is below the 4.5:1 minimum.",
      explanation:
        "The primary button renders #FFFFFF text on #5AA9F0. The measured contrast ratio is 3.1:1; WCAG AA requires 4.5:1 for text this size.",
      plainLanguage: "The main button's text is hard to read, especially outdoors or on older screens.",
      impact: "Some visitors will struggle to read your most important call to action.",
      route: "All pages",
      path: "/",
      evidenceSummary: "#FFFFFF on #5AA9F0 measures 3.1:1 (AA needs 4.5:1)",
      evidence: [
        { type: "metric", name: "Contrast ratio", value: "3.1 : 1", target: "≥ 4.5 : 1" },
        { type: "screenshot", caption: "Primary button as rendered", viewport: "desktop", issue: "contrast" },
      ],
      recommendation: "Darken the button background until the ratio reaches at least 4.5:1.",
      fix: { label: "theme.css", code: "--button-primary: #1f6fc4; /* 4.9:1 with white text */" },
    },
    {
      id: "f9",
      title: "Third-party chat script may delay first paint",
      severity: "medium",
      confidence: 68,
      kind: "suggestion",
      category: "performance",
      devices: ["desktop", "mobile"],
      summary: "A synchronous script in the document head is a likely contributor to slow rendering.",
      explanation:
        "A chat widget script is loaded synchronously in <head>. Probe did not measure the page without it, so the size of the effect is an estimate.",
      plainLanguage:
        "The chat bubble loads before your page does. Loading it afterwards would probably make the page appear sooner.",
      impact: "Estimated 300–600 ms of render delay. Not measured directly.",
      route: "All pages",
      path: "/",
      evidenceSummary: "Synchronous <script> in <head>; effect size not measured",
      evidence: [
        {
          type: "code",
          label: "Document head",
          code: '<script src="https://widget.chat-vendor.example/loader.js"></script>',
        },
      ],
      recommendation: "Load the widget with defer, or after the page becomes interactive.",
      fix: { label: "index.html", code: '<script src="https://widget.chat-vendor.example/loader.js" defer></script>' },
    },
    {
      id: "f10",
      title: "3 pages have no meta description",
      severity: "low",
      confidence: 99,
      kind: "confirmed",
      category: "seo_a11y",
      devices: ["desktop", "mobile"],
      summary: "Search engines will pick their own snippet for these pages.",
      explanation: "The pages /about, /returns and /contact have no <meta name=\"description\"> tag.",
      plainLanguage: "These pages don't say what they're about in search results.",
      impact: "Less control over how the pages appear in search results.",
      route: "/about, /returns, /contact",
      path: "/about",
      evidenceSummary: "No description tag on 3 of 12 pages",
      evidence: [{ type: "code", label: "/about · <head>", code: "<title>About us</title>\n<!-- no meta description -->" }],
      recommendation: "Add a unique description of 120–160 characters to each page.",
    },
    {
      id: "f11",
      title: "Cart drawer has no error boundary",
      severity: "low",
      confidence: 61,
      kind: "suggestion",
      category: "reliability",
      devices: ["desktop", "mobile"],
      summary: "A failure inside the cart drawer would likely take the whole page down.",
      explanation:
        "Based on the component structure visible in error stacks, the cart drawer shares a root with the page. Probe did not observe a failure here; this is a preventive suggestion.",
      plainLanguage: "If the cart ever breaks, it could blank the entire page rather than just the cart.",
      impact: "Preventive. No failure was observed during this scan.",
      route: "All pages",
      path: "/",
      evidenceSummary: "Inferred from component stack; no failure observed",
      evidence: [{ type: "code", label: "Component stack", code: "<App>\n  <Layout>\n    <CartDrawer>   ← no boundary between here and <App>" }],
      recommendation: "Wrap the cart drawer in its own error boundary with a retry action.",
    },
    {
      id: "f12",
      title: "Product pages could use structured data",
      severity: "info",
      confidence: 55,
      kind: "suggestion",
      category: "seo_a11y",
      devices: ["desktop", "mobile"],
      summary: "Adding Product schema may make listings eligible for rich results.",
      explanation:
        "No JSON-LD was found on product pages. Whether rich results appear is decided by search engines and cannot be verified by a scan.",
      plainLanguage: "A small block of metadata could let search engines show price and availability.",
      impact: "Potential improvement. Outcome is not guaranteed.",
      route: "/products/[slug]",
      path: "/products/trail-jacket",
      evidenceSummary: "No application/ld+json script on product pages",
      evidence: [{ type: "code", label: "/products/trail-jacket", code: "<!-- no <script type=\"application/ld+json\"> found -->" }],
      recommendation: "Add Product structured data with name, image, price and availability.",
    },
  ];
  return t.map(({ path, ...f }) => ({ ...f, affectedUrl: `${origin}${path}` }));
}

const CHECKS: Record<CategoryKey, { label: string; findings?: string[]; notTested?: string }[]> = {
  reliability: [
    { label: "Uncaught JavaScript errors", findings: ["f1", "f11"] },
    { label: "Failed network requests", findings: ["f3"] },
    { label: "Broken links and missing pages" },
    { label: "Form submission flows", notTested: "Needs test credentials or fixtures" },
  ],
  uiux: [
    { label: "Responsive layout", findings: ["f5"] },
    { label: "Text contrast", findings: ["f8"] },
    { label: "Overlapping or clipped elements" },
    { label: "Visual changes since last scan", notTested: "No baseline captured yet" },
  ],
  performance: [
    { label: "Core Web Vitals", findings: ["f4"] },
    { label: "Render-blocking resources", findings: ["f9"] },
    { label: "Asset weight and caching" },
  ],
  security: [
    { label: "Secrets in client bundles", findings: ["f2"] },
    { label: "Security headers", findings: ["f6"] },
    { label: "Mixed content" },
    { label: "Pages behind sign-in", notTested: "Sign-in credentials were not provided" },
  ],
  seo_a11y: [
    { label: "Image alternative text", findings: ["f7"] },
    { label: "Titles and meta tags", findings: ["f10"] },
    { label: "Structured data", findings: ["f12"] },
    { label: "Keyboard navigation", notTested: "Not part of this scan depth" },
  ],
};

interface ScanSeed {
  id: string;
  projectId: string;
  startedAt: string;
  durationSec: number;
  status: ScanStatus;
  failureReason?: string;
  devices: Device[];
  pagesExplored: number;
  findingIds: string[];
  scores: Record<CategoryKey, number | null>;
  notTested?: Partial<Record<CategoryKey, string>>;
}

const PROJECT_SEEDS = [
  { id: "prj_storefront", name: "Storefront", url: "https://storefront.example" },
  { id: "prj_docs", name: "Orbit Docs", url: "https://docs.orbit.example" },
  { id: "prj_lumen", name: "Lumen App", url: "https://app.lumen.example" },
  { id: "prj_launch", name: "Launch Page", url: "https://launch.pixel.example" },
] as const;

const ALL = ["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f11", "f12"];
const s = (r: number | null, u: number | null, p: number | null, sec: number | null, a: number | null) =>
  ({ reliability: r, uiux: u, performance: p, security: sec, seo_a11y: a }) as Record<CategoryKey, number | null>;

const SCAN_SEEDS: ScanSeed[] = [
  { id: "scn_8f3k2a", projectId: "prj_storefront", startedAt: "2026-12-13T09:42:00Z", durationSec: 168, status: "completed", devices: ["desktop", "mobile"], pagesExplored: 12, findingIds: ALL, scores: s(52, 71, 58, 49, 78) },
  { id: "scn_4z9w3e", projectId: "prj_docs", startedAt: "2026-12-12T16:05:00Z", durationSec: 94, status: "completed", devices: ["desktop", "mobile"], pagesExplored: 25, findingIds: ["f10", "f12", "f6"], scores: s(98, 94, 91, 82, 90) },
  { id: "scn_3y7v1r", projectId: "prj_lumen", startedAt: "2026-12-11T11:20:00Z", durationSec: 121, status: "partial", devices: ["desktop"], pagesExplored: 4, findingIds: ["f3", "f8", "f7", "f9", "f11"], scores: s(70, 76, 81, null, 74), notTested: { security: "The app redirected to sign-in before protected pages could be inspected" } },
  { id: "scn_1w3t4y", projectId: "prj_launch", startedAt: "2026-12-10T08:15:00Z", durationSec: 47, status: "completed", devices: ["desktop", "mobile"], pagesExplored: 3, findingIds: ["f4", "f7", "f10", "f12"], scores: s(96, 88, 67, 90, 79) },
  { id: "scn_7d1m9c", projectId: "prj_storefront", startedAt: "2026-12-09T14:31:00Z", durationSec: 173, status: "completed", devices: ["desktop", "mobile"], pagesExplored: 12, findingIds: ["f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "f9", "f10", "f12"], scores: s(50, 66, 55, 49, 74) },
  { id: "scn_5a2q8n", projectId: "prj_docs", startedAt: "2026-12-05T10:02:00Z", durationSec: 90, status: "completed", devices: ["desktop", "mobile"], pagesExplored: 24, findingIds: ["f10", "f12", "f6", "f7"], scores: s(98, 92, 88, 82, 81) },
  { id: "scn_2x5u6t", projectId: "prj_lumen", startedAt: "2026-12-04T19:48:00Z", durationSec: 30, status: "failed", failureReason: "The site did not respond within 30 seconds", devices: ["desktop", "mobile"], pagesExplored: 0, findingIds: [], scores: s(null, null, null, null, null) },
  { id: "scn_6b4x0p", projectId: "prj_storefront", startedAt: "2026-12-02T09:10:00Z", durationSec: 181, status: "completed", devices: ["desktop"], pagesExplored: 11, findingIds: ["f1", "f2", "f3", "f6", "f7", "f8", "f9", "f10"], scores: s(48, 70, 60, 47, 72) },
];

function average(values: (number | null)[]): number | null {
  const tested = values.filter((v): v is number => v !== null);
  if (tested.length === 0) return null;
  return Math.round(tested.reduce((a, b) => a + b, 0) / tested.length);
}

function countSeverities(findings: Finding[]): SeverityCounts {
  const counts: SeverityCounts = { critical: 0, high: 0, medium: 0, low: 0, info: 0 };
  for (const f of findings) counts[f.severity] += 1;
  return counts;
}

function buildCategories(
  scores: Record<CategoryKey, number | null>,
  findings: Finding[],
  notTested: Partial<Record<CategoryKey, string>>,
): CategoryResult[] {
  return CATEGORIES.map((key) => {
    const score = scores[key];
    const reason = notTested[key];
    const checks = CHECKS[key].map((check) => {
      if (score === null) return { label: check.label, status: "not_tested" as CheckStatus };
      if (check.notTested) {
        return { label: check.label, status: "not_tested" as CheckStatus, note: check.notTested };
      }
      const hits = findings.filter((f) => check.findings?.includes(f.id));
      const status: CheckStatus =
        hits.length === 0 ? "passed" : hits.some((f) => f.kind === "confirmed") ? "issues" : "review";
      return { label: check.label, status };
    });
    return { key, score, checks, ...(score === null && reason ? { notTestedReason: reason } : {}) };
  });
}

function buildReport(seed: ScanSeed, projectName: string, url: string, projectId: string | null): ScanReport {
  const findings = buildFindings(url).filter((f) => seed.findingIds.includes(f.id));
  return {
    id: seed.id,
    projectId,
    projectName,
    url,
    startedAt: seed.startedAt,
    durationSec: seed.durationSec,
    status: seed.status,
    ...(seed.failureReason ? { failureReason: seed.failureReason } : {}),
    devices: seed.devices,
    pagesExplored: seed.pagesExplored,
    score: average(Object.values(seed.scores)),
    categoryScores: seed.scores,
    severityCounts: countSeverities(findings),
    issueCount: findings.length,
    categories: buildCategories(seed.scores, findings, seed.notTested ?? {}),
    findings,
  };
}

function toSummary(report: ScanReport): ScanSummary {
  const { categories: _c, findings: _f, ...summary } = report;
  return summary;
}

export function demoReports(): ScanReport[] {
  return SCAN_SEEDS.map((seed) => {
    const project = PROJECT_SEEDS.find((p) => p.id === seed.projectId);
    return buildReport(seed, project?.name ?? "Unknown", project?.url ?? "", seed.projectId);
  });
}

export function demoScans(): ScanSummary[] {
  return demoReports().map(toSummary);
}

export function demoProjects(): Project[] {
  const scans = demoScans();
  return PROJECT_SEEDS.map((p) => {
    const own = scans.filter((scan) => scan.projectId === p.id);
    const latest = own[0];
    const latestScored = own.find((scan) => scan.score !== null);
    return {
      id: p.id,
      name: p.name,
      url: p.url,
      lastScanId: latest?.id ?? null,
      lastScannedAt: latest?.startedAt ?? null,
      lastStatus: latest?.status ?? null,
      score: latestScored?.score ?? null,
      issueCount: latestScored?.issueCount ?? 0,
      trend: own
        .map((scan) => scan.score)
        .filter((v): v is number => v !== null)
        .reverse(),
      scanCount: own.length,
    };
  });
}

export const DEMO_SCORE_TREND = [
  { label: "Oct 26", score: 66 },
  { label: "Nov 2", score: 68 },
  { label: "Nov 9", score: 67 },
  { label: "Nov 16", score: 71 },
  { label: "Nov 23", score: 73 },
  { label: "Nov 30", score: 72 },
  { label: "Dec 7", score: 76 },
  { label: "Dec 13", score: 78 },
];

/**
 * Builds the sample report shown after a simulated scan of a visitor-entered
 * address. `flags` carries the scan configuration (d/m devices, r/u/p/s/a
 * categories) so excluded areas are reported as not tested, never as passed.
 */
export function demoReportForUrl(id: string, flags: string, startedAt: string, url: string): ScanReport {
  const devices: Device[] = [];
  if (flags.includes("d")) devices.push("desktop");
  if (flags.includes("m")) devices.push("mobile");
  const base: Record<CategoryKey, number> = { reliability: 52, uiux: 71, performance: 58, security: 49, seo_a11y: 78 };
  const scores = {} as Record<CategoryKey, number | null>;
  const notTested: Partial<Record<CategoryKey, string>> = {};
  for (const key of CATEGORIES) {
    const included = flags.includes(CATEGORY_FLAG[key]);
    scores[key] = included ? base[key] : null;
    if (!included) notTested[key] = "Excluded in this scan's configuration";
  }
  const findingIds = buildFindings(url)
    .filter((f) => scores[f.category] !== null && f.devices.some((d) => devices.includes(d)))
    .map((f) => f.id);
  const host = url.replace(/^https?:\/\//, "").split("/")[0] ?? url;
  const allTested = CATEGORIES.every((key) => scores[key] !== null);
  return buildReport(
    { id, projectId: "", startedAt, durationSec: 12, status: allTested ? "completed" : "partial", devices, pagesExplored: 12, findingIds, scores, notTested },
    host,
    url,
    null,
  );
}

export function emptySeverityCounts(): SeverityCounts {
  const counts = {} as SeverityCounts;
  for (const sev of SEVERITIES) counts[sev] = 0;
  return counts;
}
