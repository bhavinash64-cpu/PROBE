import React from 'react';
import { cn } from '@/lib/utils';

interface ProbeLogoProps {
  className?: string;
  size?: number;
  showWordmark?: boolean;
  showTagline?: boolean;
}

/**
 * Official Probe geometric precision mark:
 * Four calibrated scanning brackets framing a central Signal point.
 */
export function ProbeMark({
  className,
  size = 24,
  accentDot = false,
}: {
  className?: string;
  size?: number;
  accentDot?: boolean;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn('shrink-0', className)}
      aria-hidden="true"
    >
      {/* Top-left bracket */}
      <path d="M5 11V6.5C5 5.67 5.67 5 6.5 5H11" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" />
      {/* Top-right bracket */}
      <path d="M21 5H25.5C26.33 5 27 5.67 27 6.5V11" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" />
      {/* Bottom-left bracket */}
      <path d="M5 21V25.5C5 26.33 5.67 27 6.5 27H11" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" />
      {/* Bottom-right bracket */}
      <path d="M21 27H25.5C26.33 27 27 26.33 27 25.5V21" stroke="currentColor" strokeWidth="2.4" strokeLinecap="square" />
      {/* Broken-ring optical core */}
      <path
        d="M16 10.25C12.82 10.25 10.25 12.82 10.25 16C10.25 19.18 12.82 21.75 16 21.75C19.18 21.75 21.75 19.18 21.75 16"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      {/* Central detection point */}
      <circle
        cx="16"
        cy="16"
        r="2.4"
        fill={accentDot ? 'var(--lime)' : 'currentColor'}
      />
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
  size = 22,
  showWordmark = true,
  showTagline = false,
}: ProbeLogoProps) {
  return (
    <span className={cn('inline-flex items-center gap-2.5 select-none', className)}>
      <span className="flex size-7 items-center justify-center rounded-md border border-border bg-primary text-primary-foreground">
        <ProbeMark size={Math.min(size, 18)} className="text-primary-foreground" accentDot />
      </span>
      {showWordmark && (
        <span className="inline-flex flex-col leading-none">
          <span className="text-[15px] font-semibold tracking-[-0.025em] text-foreground">
            PROBE
          </span>
          {showTagline && (
            <span className="mt-0.5 text-[11px] font-normal text-muted-foreground">
              Find what breaks before your users do.
            </span>
          )}
        </span>
      )}
    </span>
  );
}
