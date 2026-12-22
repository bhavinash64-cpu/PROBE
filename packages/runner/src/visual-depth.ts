import type { Page } from 'playwright';

export interface LogoAuditResult {
  found: boolean;
  kind?: 'img' | 'svg';
  width: number;
  height: number;
  naturalWidth?: number;
  naturalHeight?: number;
  issues: string[];
  selector?: string;
}

export interface TypographyAuditResult {
  fontFamilies: string[];
  fontFamilyCount: number;
  h1SizePx: number | null;
  h2SizePx: number | null;
  bodySizePx: number | null;
  minTextSizePx: number | null;
  tinyTextCount: number;
  hierarchyInverted: boolean;
  crampedLineHeightCount: number;
  overlongLineCount: number;
  lowContrastCount: number;
  lowContrastSamples: string[];
  mobileSmallInputs: number;
}

export interface ImageSizingIssue {
  src: string;
  kind: 'distorted' | 'oversized' | 'blurry';
  detail: string;
}

export interface VisualDepthMetrics {
  logo: LogoAuditResult;
  typography: TypographyAuditResult;
  imageIssues: ImageSizingIssue[];
}

export async function runVisualDepthAudit(
  page: Page,
  isMobileViewport = false
): Promise<VisualDepthMetrics> {
  return page
    .evaluate((isMobile) => {
      // --- Helpers for exact WCAG relative luminance contrast ---
      const parseRgba = (raw: string): [number, number, number, number] | null => {
        const m = raw.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
        if (!m) return null;
        return [
          Number(m[1]),
          Number(m[2]),
          Number(m[3]),
          m[4] !== undefined ? Number(m[4]) : 1,
        ];
      };
      const lum = ([r, g, b]: [number, number, number]) => {
        const chan = (c: number) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * chan(r) + 0.7152 * chan(g) + 0.0722 * chan(b);
      };
      const contrastRatio = (fg: [number, number, number], bg: [number, number, number]) => {
        const l1 = lum(fg);
        const l2 = lum(bg);
        const lighter = Math.max(l1, l2);
        const darker = Math.min(l1, l2);
        return (lighter + 0.05) / (darker + 0.05);
      };
      const effectiveBg = (el: Element): [number, number, number] => {
        let cur: Element | null = el;
        while (cur) {
          const rgba = parseRgba(window.getComputedStyle(cur).backgroundColor);
          if (rgba && rgba[3] > 0.65) return [rgba[0], rgba[1], rgba[2]];
          cur = cur.parentElement;
        }
        return [255, 255, 255];
      };

      // --- 1. Logo Verification & Sizing Audit ---
      const logoCandidate = (document.querySelector(
        'header [class*="logo" i], nav [class*="logo" i], header img[alt*="logo" i], header a[href="/"] img, header a[href="/"] svg, nav a[href="/"] svg, [data-testid*="logo" i], img[alt*="logo" i]'
      ) ?? document.querySelector('header svg, header img')) as Element | null;

      const logo: LogoAuditResult = {
        found: false,
        width: 0,
        height: 0,
        issues: [],
      };

      if (logoCandidate) {
        const r = logoCandidate.getBoundingClientRect();
        const isImg = logoCandidate.tagName.toLowerCase() === 'img';
        logo.found = r.width > 0 && r.height > 0;
        logo.kind = isImg ? 'img' : 'svg';
        logo.width = Math.round(r.width);
        logo.height = Math.round(r.height);
        logo.selector = `${logoCandidate.tagName.toLowerCase()}${logoCandidate.className && typeof logoCandidate.className === 'string' ? '.' + logoCandidate.className.trim().split(/\s+/).slice(0, 2).join('.') : ''}`;

        if (r.height > 0 && r.height < 14) {
          logo.issues.push(`Logo is unusually tiny (${Math.round(r.height)}px tall)`);
        }
        if (r.height > 96) {
          logo.issues.push(`Header logo is oversized (${Math.round(r.height)}px tall)`);
        }
        if (isImg) {
          const img = logoCandidate as HTMLImageElement;
          logo.naturalWidth = img.naturalWidth;
          logo.naturalHeight = img.naturalHeight;
          if (!img.complete || img.naturalWidth === 0) {
            logo.issues.push('Brand logo image failed to load');
          } else {
            if (img.naturalWidth < r.width * 0.85) {
              logo.issues.push(
                `Logo raster resolution (${img.naturalWidth}px) is smaller than rendered width (${Math.round(r.width)}px) — may look blurry`
              );
            }
            const natRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
            const renRatio = r.width / Math.max(1, r.height);
            if (Math.abs(natRatio - renRatio) / Math.max(0.1, natRatio) > 0.2) {
              logo.issues.push('Brand logo aspect ratio appears stretched/distorted');
            }
          }
        }
      }

      // --- 2. Typography Scale, Hierarchy, Line Height, Measure & Contrast ---
      const fontSet = new Set<string>();
      const h1 = document.querySelector('h1');
      const h2 = document.querySelector('h2');
      const firstP = Array.from(document.querySelectorAll('p')).find((p) => {
        const t = (p.textContent ?? '').trim();
        const r = p.getBoundingClientRect();
        return t.length > 25 && r.width > 0 && r.height > 0;
      });

      const h1SizePx = h1 ? Math.round(parseFloat(window.getComputedStyle(h1).fontSize)) : null;
      const h2SizePx = h2 ? Math.round(parseFloat(window.getComputedStyle(h2).fontSize)) : null;
      const bodySizePx = firstP ? Math.round(parseFloat(window.getComputedStyle(firstP).fontSize)) : null;

      let minTextSizePx: number | null = null;
      let tinyTextCount = 0;
      let crampedLineHeightCount = 0;
      let overlongLineCount = 0;
      let lowContrastCount = 0;
      const lowContrastSamples: string[] = [];

      const textNodes = Array.from(
        document.querySelectorAll('h1, h2, h3, p, a, button, span, li, label')
      ).slice(0, 220);

      for (const el of textNodes) {
        const txt = (el.textContent ?? '').trim();
        if (txt.length < 2) continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.2) continue;

        const fs = parseFloat(st.fontSize);
        if (!Number.isFinite(fs) || fs <= 0) continue;
        const firstFont = st.fontFamily.split(',')[0]?.replace(/['"]/g, '').trim();
        if (firstFont && firstFont !== 'inherit') fontSet.add(firstFont);

        if (minTextSizePx === null || fs < minTextSizePx) minTextSizePx = Math.round(fs * 10) / 10;
        if (fs < 10.5 && txt.length >= 4) tinyTextCount++;

        const lh = parseFloat(st.lineHeight);
        if (el.tagName.toLowerCase() === 'p' && txt.length > 60 && Number.isFinite(lh)) {
          if (lh / fs < 1.18) crampedLineHeightCount++;
          if (r.width > fs * 62) overlongLineCount++;
        }

        // WCAG AA contrast check on leaf-ish readable elements
        if (el.children.length === 0 && txt.length >= 3 && lowContrastCount < 20) {
          const fg = parseRgba(st.color);
          const bg = effectiveBg(el);
          if (fg && fg[3] > 0.7) {
            const ratio = contrastRatio([fg[0], fg[1], fg[2]], bg);
            const isLarge = fs >= 24 || (fs >= 18.66 && Number(st.fontWeight) >= 700);
            const minReq = isLarge ? 3.0 : 4.5;
            if (ratio < minReq) {
              lowContrastCount++;
              if (lowContrastSamples.length < 3) {
                lowContrastSamples.push(`"${txt.slice(0, 24)}" (${ratio.toFixed(1)}:1 < ${minReq}:1)`);
              }
            }
          }
        }
      }

      // Mobile iOS auto-zoom trap: visible inputs < 16px trigger unwanted zoom on Safari/iOS
      let mobileSmallInputs = 0;
      if (isMobile) {
        const inputs = Array.from(document.querySelectorAll('input, select, textarea'));
        for (const el of inputs) {
          const type = (el.getAttribute('type') ?? '').toLowerCase();
          if (type === 'hidden' || type === 'checkbox' || type === 'radio') continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const fs = parseFloat(window.getComputedStyle(el).fontSize);
          if (Number.isFinite(fs) && fs < 16) mobileSmallInputs++;
        }
      }

      const hierarchyInverted = Boolean(
        (h1SizePx !== null && h2SizePx !== null && h2SizePx > h1SizePx + 2) ||
          (h1SizePx !== null && bodySizePx !== null && h1SizePx < bodySizePx)
      );

      // --- 3. Image Aspect Distortion, Blurry Upscale & Oversized Raster Assets ---
      const imageIssues: ImageSizingIssue[] = [];
      for (const img of Array.from(document.querySelectorAll('img')).slice(0, 40)) {
        if (!img.complete || img.naturalWidth === 0) continue;
        const r = img.getBoundingClientRect();
        if (r.width < 28 || r.height < 28) continue;
        const fit = window.getComputedStyle(img).objectFit;
        const src = (img.getAttribute('src') ?? '').slice(0, 100);

        if (fit !== 'cover' && fit !== 'contain' && fit !== 'scale-down') {
          const natRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
          const renRatio = r.width / Math.max(1, r.height);
          const skew = Math.abs(natRatio - renRatio) / Math.max(0.1, natRatio);
          if (skew > 0.25 && imageIssues.length < 6) {
            imageIssues.push({
              src,
              kind: 'distorted',
              detail: `Natural ${img.naturalWidth}×${img.naturalHeight} rendered as ${Math.round(r.width)}×${Math.round(r.height)} (${Math.round(skew * 100)}% aspect skew)`,
            });
          }
        }
        if (img.naturalWidth < r.width * 0.65 && imageIssues.length < 6) {
          imageIssues.push({
            src,
            kind: 'blurry',
            detail: `Upscaled from ${img.naturalWidth}px native width to ${Math.round(r.width)}px`,
          });
        } else if (img.naturalWidth > r.width * 2.8 && img.naturalWidth >= 1000 && imageIssues.length < 6) {
          imageIssues.push({
            src,
            kind: 'oversized',
            detail: `${img.naturalWidth}px image rendered in a ${Math.round(r.width)}px slot`,
          });
        }
      }

      return {
        logo,
        typography: {
          fontFamilies: Array.from(fontSet).slice(0, 6),
          fontFamilyCount: fontSet.size,
          h1SizePx,
          h2SizePx,
          bodySizePx,
          minTextSizePx,
          tinyTextCount,
          hierarchyInverted,
          crampedLineHeightCount,
          overlongLineCount,
          lowContrastCount,
          lowContrastSamples,
          mobileSmallInputs,
        },
        imageIssues,
      };
    }, isMobileViewport)
    .catch(() => ({
      logo: { found: false, width: 0, height: 0, issues: [] },
      typography: {
        fontFamilies: [],
        fontFamilyCount: 0,
        h1SizePx: null,
        h2SizePx: null,
        bodySizePx: null,
        minTextSizePx: null,
        tinyTextCount: 0,
        hierarchyInverted: false,
        crampedLineHeightCount: 0,
        overlongLineCount: 0,
        lowContrastCount: 0,
        lowContrastSamples: [],
        mobileSmallInputs: 0,
      },
      imageIssues: [],
    }));
}
