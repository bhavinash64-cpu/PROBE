import type { Page } from 'playwright';
import type { OverlapRecord, SwarmCursorPoint, ViewportMetrics } from './types.js';

export async function waitForDomStability(
  page: Page,
  quietMs = 450,
  maxWaitMs = 3_000
): Promise<void> {
  await page
    .evaluate(
      ({ quiet, max }) =>
        new Promise<void>((resolve) => {
          let timer: ReturnType<typeof setTimeout>;
          const hard = setTimeout(() => {
            observer.disconnect();
            resolve();
          }, max);
          const reset = () => {
            clearTimeout(timer);
            timer = setTimeout(() => {
              clearTimeout(hard);
              observer.disconnect();
              resolve();
            }, quiet);
          };
          const observer = new MutationObserver(reset);
          if (document.documentElement) {
            observer.observe(document.documentElement, {
              childList: true,
              subtree: true,
              attributes: true,
            });
          }
          reset();
        }),
      { quiet: quietMs, max: maxWaitMs }
    )
    .catch(() => {});
}

export async function syncSwarmCursorsDom(
  page: Page,
  cursors: SwarmCursorPoint[]
): Promise<void> {
  await page
    .evaluate((points) => {
      let layer = document.getElementById('__probe_swarm_cursors__');
      if (!layer) {
        layer = document.createElement('div');
        layer.id = '__probe_swarm_cursors__';
        layer.setAttribute('aria-hidden', 'true');
        layer.style.cssText =
          'position:fixed;inset:0;z-index:2147483647;pointer-events:none;overflow:hidden;';
        document.documentElement.appendChild(layer);
      }
      for (const p of points) {
        const id = `__probe_cursor_${p.agentId}__`;
        let node = document.getElementById(id);
        if (!node) {
          node = document.createElement('div');
          node.id = id;
          node.style.cssText =
            'position:fixed;left:0;top:0;pointer-events:none;transition:transform 220ms cubic-bezier(0.22,1,0.36,1);will-change:transform;';
          node.innerHTML = `
            <div data-role="ring" style="position:absolute;left:-14px;top:-14px;width:28px;height:28px;border-radius:999px;opacity:0;transform:scale(0.5);transition:all 180ms ease;"></div>
            <svg width="20" height="20" viewBox="0 0 24 24" style="filter:drop-shadow(0 2px 4px rgba(0,0,0,0.35));display:block;">
              <path d="M3 2l7.2 19.2 2.9-7.9 7.9-2.9L3 2z" fill="${p.color}" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"/>
            </svg>
            <div data-role="tag" style="position:absolute;left:16px;top:14px;background:${p.color};color:#0B0F17;font:700 10px/1 ui-monospace,monospace;padding:3px 6px;border-radius:6px;white-space:nowrap;border:1.5px solid #FFFFFF;box-shadow:0 2px 8px rgba(0,0,0,0.28);"></div>
          `;
          layer.appendChild(node);
        }
        node.style.transform = `translate3d(${Math.round(p.x)}px, ${Math.round(p.y)}px, 0)`;
        const ring = node.querySelector('[data-role="ring"]') as HTMLDivElement | null;
        if (ring) {
          if (p.alert) {
            ring.style.border = '2.5px solid #F43F5E';
            ring.style.background = 'rgba(244,63,94,0.26)';
            ring.style.opacity = '1';
            ring.style.transform = 'scale(1.45)';
          } else if (p.clicking) {
            ring.style.border = `2px solid ${p.color}`;
            ring.style.background = `${p.color}40`;
            ring.style.opacity = '1';
            ring.style.transform = 'scale(1.35)';
          } else {
            ring.style.opacity = '0';
            ring.style.transform = 'scale(0.6)';
          }
        }
        const tag = node.querySelector('[data-role="tag"]') as HTMLDivElement | null;
        if (tag) {
          const textColor =
            p.agentId === 'clicker' || p.agentId === 'forms' || p.agentId === 'layout'
              ? '#0B0F17'
              : '#FFFFFF';
          tag.style.color = textColor;
          tag.textContent = `${p.label}${p.action ? ` · ${p.action.slice(0, 22)}` : ''}`;
        }
      }
    }, cursors)
    .catch(() => {});
}

export async function removeBotCursor(page: Page): Promise<void> {
  await page
    .evaluate(() => {
      document.getElementById('__probe_swarm_cursors__')?.remove();
    })
    .catch(() => {});
}

export async function captureFrame(page: Page, quality = 56): Promise<string | undefined> {
  try {
    const buf = await page.screenshot({ fullPage: false, type: 'jpeg', quality });
    return buf.toString('base64');
  } catch {
    return undefined;
  }
}

export async function inspectViewportDom(
  page: Page,
  vpName: ViewportMetrics['viewport'],
  currentUrl: string
): Promise<{
  metrics: Omit<ViewportMetrics, 'viewport' | 'width' | 'height' | 'screenshotBase64'>;
  overlaps: OverlapRecord[];
}> {
  return page.evaluate(
    ({ viewport, pageUrl }) => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const clampBox = (r: { left: number; top: number; width: number; height: number }) => ({
        x: Math.max(0, Math.round(r.left)),
        y: Math.max(0, Math.round(r.top)),
        width: Math.max(12, Math.round(r.width)),
        height: Math.max(12, Math.round(r.height)),
        viewportWidth: vw,
        viewportHeight: vh,
      });

      const scrollWidth = document.documentElement.scrollWidth;
      const overflowX = Math.max(0, scrollWidth - vw);
      let firstOverflowBox: ReturnType<typeof clampBox> | undefined;
      if (overflowX > 2) {
        const offender = Array.from(document.querySelectorAll('body *')).find((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 12 && r.height > 8 && r.right > vw + 2 && r.top >= 0 && r.top < vh;
        });
        if (offender) firstOverflowBox = clampBox(offender.getBoundingClientRect());
      }

      const brokenImgEls = Array.from(document.querySelectorAll('img')).filter(
        (img) => img.complete && img.naturalWidth === 0
      );
      const brokenImages = brokenImgEls.map((img) => img.getAttribute('src') ?? '(empty src)');
      let firstBrokenImageBox: ReturnType<typeof clampBox> | undefined;
      if (brokenImgEls[0]) {
        const r = brokenImgEls[0].getBoundingClientRect();
        if (r.width >= 4 && r.height >= 4) firstBrokenImageBox = clampBox(r);
      }

      const smallTapEls =
        vw <= 768
          ? Array.from(document.querySelectorAll('a, button, [role="button"]')).filter((el) => {
              const r = el.getBoundingClientRect();
              return r.width > 0 && r.height > 0 && (r.width < 44 || r.height < 44) && r.bottom > 0 && r.top < vh;
            })
          : [];
      const smallTapTargets = smallTapEls.length;
      let firstSmallTapBox: ReturnType<typeof clampBox> | undefined;
      if (smallTapEls[0]) firstSmallTapBox = clampBox(smallTapEls[0].getBoundingClientRect());

      const clippedEls = Array.from(
        document.querySelectorAll('p, span, a, button, h1, h2, h3, h4, td, th, li, label')
      )
        .slice(0, 180)
        .filter((el) => {
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden') return false;
          if (style.textOverflow === 'ellipsis') return false;
          if (style.overflowX !== 'hidden' && style.overflow !== 'hidden') return false;
          const r = el.getBoundingClientRect();
          if (r.width < 20 || r.height < 12) return false;
          return el.scrollWidth > el.clientWidth + 8;
        });
      const clippedElements = clippedEls.length;
      let firstClippedBox: ReturnType<typeof clampBox> | undefined;
      if (clippedEls[0]) {
        const r = clippedEls[0].getBoundingClientRect();
        if (r.bottom > 0 && r.top < vh) firstClippedBox = clampBox(r);
      }

      // Detect overlapping interactive controls using per-line client rects so multi-line wrapped inline links are not falsely flagged
      const interactive = Array.from(
        document.querySelectorAll('button, a[href], input:not([type="hidden"]), select')
      )
        .filter((el) => {
          const style = window.getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0)
            return false;
          const r = el.getBoundingClientRect();
          return r.width >= 10 && r.height >= 10 && r.bottom > 0 && r.top < window.innerHeight;
        })
        .slice(0, 60)
        .map((el) => {
          const rects = Array.from(el.getClientRects()).filter(
            (r) => r.width >= 4 && r.height >= 4 && r.bottom > 0 && r.top < window.innerHeight
          );
          return {
            el,
            rects: rects.length > 0 ? rects : [el.getBoundingClientRect()],
            label: (el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 32),
          };
        });

      const overlaps: OverlapRecord[] = [];
      for (let i = 0; i < interactive.length && overlaps.length < 5; i++) {
        const a = interactive[i]!;
        for (let j = i + 1; j < interactive.length && overlaps.length < 5; j++) {
          const b = interactive[j]!;
          if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
          let overlapBox: ReturnType<typeof clampBox> | undefined;
          for (const ra of a.rects) {
            if (overlapBox) break;
            for (const rb of b.rects) {
              const ix = Math.max(0, Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left));
              const iy = Math.max(0, Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top));
              const interArea = ix * iy;
              if (interArea <= 0) continue;
              const minArea = Math.min(ra.width * ra.height, rb.width * rb.height);
              if (minArea > 0 && interArea / minArea > 0.35) {
                const left = Math.min(ra.left, rb.left);
                const top = Math.min(ra.top, rb.top);
                overlapBox = clampBox({
                  left,
                  top,
                  width: Math.max(ra.right, rb.right) - left,
                  height: Math.max(ra.bottom, rb.bottom) - top,
                });
                break;
              }
            }
          }
          if (overlapBox) {
            overlaps.push({
              firstLabel: a.label,
              secondLabel: b.label,
              url: pageUrl,
              viewport,
              boundingBox: overlapBox,
            });
          }
        }
      }

      return {
        metrics: {
          scrollWidth,
          overflowX,
          clippedElements,
          brokenImages,
          smallTapTargets,
          ...(firstOverflowBox ? { firstOverflowBox } : {}),
          ...(firstClippedBox ? { firstClippedBox } : {}),
          ...(firstSmallTapBox ? { firstSmallTapBox } : {}),
          ...(firstBrokenImageBox ? { firstBrokenImageBox } : {}),
        },
        overlaps,
      };
    },
    { viewport: vpName, pageUrl: currentUrl }
  );
}

export async function runDeepDomAudit(page: Page): Promise<{
  unlabeled: number;
  dupIds: number;
  missingMain: boolean;
  spinners: number;
  reverseTabnabbingLinks: number;
  insecureForms: number;
  missingHtmlLang: boolean;
  missingViewportMeta: boolean;
  zoomDisabledMeta: boolean;
  buttonsMissingType: number;
  giantInlineSvgs: number;
  nonLazyBelowFoldImages: number;
  oversizedStickyHeaderPx: number;
  outlineNoneControls: number;
  blockingOverlayDetected: boolean;
}> {
  return page
    .evaluate(() => {
      const fields = Array.from(document.querySelectorAll('input, select, textarea'));
      let unlabeled = 0;
      for (const el of fields) {
        const tag = el.tagName.toLowerCase();
        const type = (el.getAttribute('type') ?? '').toLowerCase();
        if (type === 'hidden' || type === 'submit' || type === 'button' || type === 'reset') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        const id = el.getAttribute('id');
        const hasForLabel = id ? Boolean(document.querySelector(`label[for="${CSS.escape(id)}"]`)) : false;
        const wrapped = Boolean(el.closest('label'));
        const aria = el.getAttribute('aria-label') || el.getAttribute('aria-labelledby');
        if (!hasForLabel && !wrapped && !aria && (tag === 'input' || tag === 'select' || tag === 'textarea')) {
          unlabeled++;
        }
      }

      const idCounts = new Map<string, number>();
      for (const node of Array.from(document.querySelectorAll('[id]'))) {
        const val = node.getAttribute('id')?.trim();
        if (!val || val.startsWith('__probe_')) continue;
        idCounts.set(val, (idCounts.get(val) ?? 0) + 1);
      }
      let dupIds = 0;
      for (const c of idCounts.values()) {
        if (c > 1) dupIds++;
      }

      const hasMain = Boolean(document.querySelector('main, [role="main"]'));
      const spinners = Array.from(
        document.querySelectorAll('[aria-busy="true"], [role="progressbar"]')
      ).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }).length;

      // Reverse tabnabbing: target="_blank" without rel="noopener"
      const reverseTabnabbingLinks = Array.from(
        document.querySelectorAll('a[target="_blank"]')
      ).filter((a) => {
        const href = (a.getAttribute('href') ?? '').trim();
        if (!/^https?:\/\//i.test(href)) return false;
        try {
          if (new URL(href).origin === window.location.origin) return false;
        } catch {
          return false;
        }
        const rel = (a.getAttribute('rel') ?? '').toLowerCase();
        return !rel.includes('noopener');
      }).length;

      // Plaintext HTTP form actions on HTTPS origins
      const insecureForms =
        window.location.protocol === 'https:'
          ? Array.from(document.querySelectorAll('form[action]')).filter((f) =>
              /^http:\/\//i.test((f.getAttribute('action') ?? '').trim())
            ).length
          : 0;

      // HTML lang & responsive viewport meta hygiene
      const missingHtmlLang = !(document.documentElement.getAttribute('lang') ?? '').trim();
      const vpMeta = document.querySelector('meta[name="viewport"]');
      const vpContent = (vpMeta?.getAttribute('content') ?? '').toLowerCase();
      const missingViewportMeta = !vpMeta;
      const zoomDisabledMeta =
        Boolean(vpMeta) &&
        (/user-scalable\s*=\s*(?:no|0)/i.test(vpContent) ||
          /maximum-scale\s*=\s*1(?:\.0+)?(?:\D|$)/i.test(vpContent));

      // Buttons inside <form> missing explicit type (can cause unintended submits)
      const buttonsMissingType = Array.from(document.querySelectorAll('form button')).filter(
        (b) => !b.getAttribute('type')
      ).length;

      // Giant inline SVGs bloating DOM/INP (>250 primitive nodes)
      const giantInlineSvgs = Array.from(document.querySelectorAll('svg')).filter(
        (svg) => svg.querySelectorAll('path, circle, rect, line, polygon, polyline, ellipse').length > 250
      ).length;

      // Below-the-fold images missing loading="lazy"
      const nonLazyBelowFoldImages = Array.from(document.querySelectorAll('img')).filter((img) => {
        const r = img.getBoundingClientRect();
        if (r.width < 48 || r.height < 48) return false;
        if (r.top < window.innerHeight * 1.5) return false;
        const loading = (img.getAttribute('loading') ?? '').toLowerCase();
        return loading !== 'lazy';
      }).length;

      // Oversized sticky/fixed top headers crowding >22% of viewport height
      let oversizedStickyHeaderPx = 0;
      for (const el of Array.from(document.querySelectorAll('header, nav, [role="banner"]'))) {
        const st = window.getComputedStyle(el);
        if (st.position !== 'fixed' && st.position !== 'sticky') continue;
        const r = el.getBoundingClientRect();
        if (r.top > 12 || r.width < window.innerWidth * 0.6) continue;
        if (r.height > window.innerHeight * 0.22 && r.height > oversizedStickyHeaderPx) {
          oversizedStickyHeaderPx = Math.round(r.height);
        }
      }

      // Detect oversized fixed/modal consent or promo overlay obscuring >40% of viewport
      const blockingOverlayDetected = Array.from(
        document.querySelectorAll('[role="dialog"], [aria-modal="true"], [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i]')
      ).some((el) => {
        const st = window.getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) < 0.5) return false;
        if (st.position !== 'fixed' && st.position !== 'sticky') return false;
        const r = el.getBoundingClientRect();
        const areaRatio = (r.width * r.height) / Math.max(1, window.innerWidth * window.innerHeight);
        return areaRatio > 0.28;
      });

      // Detect inline focus suppression (`outline: none` / `0px` with no visible ring on interactive buttons/links)
      const outlineNoneControls = Array.from(
        document.querySelectorAll('button, a[href], input')
      )
        .slice(0, 80)
        .filter((el) => {
          const st = window.getComputedStyle(el);
          if (st.display === 'none' || st.visibility === 'hidden') return false;
          const styleAttr = (el.getAttribute('style') ?? '').toLowerCase();
          return (
            /outline\s*:\s*(?:none|0(?:px)?)/i.test(styleAttr) &&
            (!st.boxShadow || st.boxShadow === 'none')
          );
        }).length;

      return {
        unlabeled,
        dupIds,
        missingMain: !hasMain,
        spinners,
        reverseTabnabbingLinks,
        insecureForms,
        missingHtmlLang,
        missingViewportMeta,
        zoomDisabledMeta,
        buttonsMissingType,
        giantInlineSvgs,
        nonLazyBelowFoldImages,
        oversizedStickyHeaderPx,
        outlineNoneControls,
        blockingOverlayDetected,
      };
    })
    .catch(() => ({
      unlabeled: 0,
      dupIds: 0,
      missingMain: false,
      spinners: 0,
      reverseTabnabbingLinks: 0,
      insecureForms: 0,
      missingHtmlLang: false,
      missingViewportMeta: false,
      zoomDisabledMeta: false,
      buttonsMissingType: 0,
      giantInlineSvgs: 0,
      nonLazyBelowFoldImages: 0,
      oversizedStickyHeaderPx: 0,
      outlineNoneControls: 0,
      blockingOverlayDetected: false,
    }));
}
