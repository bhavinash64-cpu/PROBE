import React from 'react';
import { cn } from '@/lib/utils';

interface ProbeLogoProps {
  className?: string;
  size?: number;
  showWordmark?: boolean;
  showTagline?: boolean;
}

/**
 * Official Probe™ brand mark (adapted cleanly from brand/LOGOS.png):
 * Broken-ring precision aperture with light beam converging on the core dot.
 */
export function ProbeMark({
  className,
  size = 24,
}: {
  className?: string;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="probeBeam" x1="6" y1="58" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.95" />
        </linearGradient>
      </defs>
      {/* Broken-ring aperture */}
      <path
        d="M32 10C19.85 10 10 19.85 10 32C10 35.1 10.64 38.05 11.8 40.72L18.1 37.9C17.39 36.07 17 34.08 17 32C17 23.72 23.72 17 32 17C40.28 17 47 23.72 47 32C47 40.28 40.28 47 32 47C29.9 47 27.9 46.57 26.08 45.79L23.3 52.18C25.98 53.35 28.92 54 32 54C44.15 54 54 44.15 54 32C54 19.85 44.15 10 32 10Z"
        fill="currentColor"
      />
      {/* Light beam entering aperture */}
      <polygon points="4,56 14,60 32,32" fill="url(#probeBeam)" />
      {/* Core detection dot */}
      <circle cx="32" cy="32" r="4.5" fill="currentColor" />
    </svg>
  );
}

export function LogoMark(props: { className?: string; size?: number }) {
  return <ProbeMark {...props} />;
}

export function Logo(props: ProbeLogoProps) {
  return <ProbeLogo {...props} />;
}

export function ProbeLogo({
  className,
  size = 24,
  showWordmark = true,
  showTagline = false,
}: ProbeLogoProps) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <ProbeMark size={size} className="text-foreground" />
      {showWordmark && (
        <span className="inline-flex flex-col leading-none">
          <span className="text-[18px] font-semibold tracking-[-0.03em] text-foreground">
            Probe
            <sup className="ml-0.5 text-[8px] font-medium tracking-normal text-muted-foreground">
              TM
            </sup>
          </span>
          {showTagline && (
            <span className="mt-1 text-[11px] font-normal text-muted-foreground">
              Find what breaks before your users do.
            </span>
          )}
        </span>
      )}
    </span>
  );
}
