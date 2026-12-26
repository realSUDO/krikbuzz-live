"use client";

import { cn } from "@/lib/utils";

export type TeamFlagSize = "xs" | "sm" | "md" | "lg";

const SIZE_CLASSES: Record<TeamFlagSize, string> = {
  xs: "h-[14px] w-[21px] rounded-[2px]",
  sm: "h-[18px] w-[27px] rounded-[3px]",
  md: "h-[24px] w-[36px] rounded-[4px]",
  lg: "h-[30px] w-[45px] rounded-[5px]",
};

function renderFlagSvg(code: string) {
  switch (code) {
    case "IND":
      return (
        <svg viewBox="0 0 36 24" aria-hidden="true" className="h-full w-full">
          <rect width="36" height="8" y="0" fill="#FF9933" />
          <rect width="36" height="8" y="8" fill="#FFFFFF" />
          <rect width="36" height="8" y="16" fill="#138808" />
          <circle cx="18" cy="12" r="3.1" fill="none" stroke="#000080" strokeWidth="0.65" />
          <circle cx="18" cy="12" r="0.65" fill="#000080" />
          {Array.from({ length: 12 }).map((_, i) => {
            const angle = (i * 30 * Math.PI) / 180;
            const x2 = 18 + Math.cos(angle) * 2.9;
            const y2 = 12 + Math.sin(angle) * 2.9;
            return (
              <line
                key={i}
                x1="18"
                y1="12"
                x2={x2.toFixed(2)}
                y2={y2.toFixed(2)}
                stroke="#000080"
                strokeWidth="0.32"
              />
            );
          })}
        </svg>
      );

    case "AUS":
      return (
        <svg viewBox="0 0 36 24" aria-hidden="true" className="h-full w-full">
          <rect width="36" height="24" fill="#012169" />
          {/* Canton Union Jack */}
          <g>
            <rect width="18" height="12" fill="#012169" />
            <path d="M0,0 L18,12 M18,0 L0,12" stroke="#FFFFFF" strokeWidth="2.4" />
            <path d="M0,0 L18,12 M18,0 L0,12" stroke="#C8102E" strokeWidth="1.1" />
            <path d="M9,0 V12 M0,6 H18" stroke="#FFFFFF" strokeWidth="3.6" />
            <path d="M9,0 V12 M0,6 H18" stroke="#C8102E" strokeWidth="2" />
          </g>
          {/* Commonwealth Star */}
          <circle cx="9" cy="18" r="2.2" fill="#FFFFFF" />
          <circle cx="9" cy="18" r="0.6" fill="#012169" opacity="0.01" />
          {/* Southern Cross */}
          <circle cx="27" cy="5.5" r="1.25" fill="#FFFFFF" />
          <circle cx="31.5" cy="9.5" r="1.2" fill="#FFFFFF" />
          <circle cx="23.2" cy="10.8" r="1.2" fill="#FFFFFF" />
          <circle cx="27.2" cy="18.2" r="1.35" fill="#FFFFFF" />
          <circle cx="29.8" cy="13.8" r="0.7" fill="#FFFFFF" />
        </svg>
      );

    case "ENG":
      return (
        <svg viewBox="0 0 36 24" aria-hidden="true" className="h-full w-full">
          <rect width="36" height="24" fill="#FFFFFF" />
          <rect x="15.5" y="0" width="5" height="24" fill="#C8102E" />
          <rect x="0" y="9.5" width="36" height="5" fill="#C8102E" />
        </svg>
      );

    case "SA":
      return (
        <svg viewBox="0 0 36 24" aria-hidden="true" className="h-full w-full">
          <rect width="36" height="12" y="0" fill="#DE3831" />
          <rect width="36" height="12" y="12" fill="#002395" />
          <path d="M0,0 L16,12 L0,24 Z" fill="#FFB612" />
          <path d="M0,0 L16.2,12 L36,12 L36,9.2 L17,9.2 L4.6,0 Z M0,24 L16.2,12 L36,12 L36,14.8 L17,14.8 L4.6,24 Z" fill="#FFFFFF" />
          <path d="M0,1.2 L14.4,12 L0,22.8 L0,24 L3.4,24 L16.6,14 L36,14 L36,10 L16.6,10 L3.4,0 L0,0 Z" fill="#007A4D" />
          <path d="M0,3 L12,12 L0,21 Z" fill="#FFB612" />
          <path d="M0,4.8 L9.6,12 L0,19.2 Z" fill="#000000" />
        </svg>
      );

    case "NZ":
      return (
        <svg viewBox="0 0 36 24" aria-hidden="true" className="h-full w-full">
          <rect width="36" height="24" fill="#00247D" />
          {/* Canton Union Jack */}
          <g>
            <rect width="18" height="12" fill="#00247D" />
            <path d="M0,0 L18,12 M18,0 L0,12" stroke="#FFFFFF" strokeWidth="2.4" />
            <path d="M0,0 L18,12 M18,0 L0,12" stroke="#C8102E" strokeWidth="1.1" />
            <path d="M9,0 V12 M0,6 H18" stroke="#FFFFFF" strokeWidth="3.6" />
            <path d="M9,0 V12 M0,6 H18" stroke="#C8102E" strokeWidth="2" />
          </g>
          {/* Red Southern Cross with white outline */}
          <circle cx="27" cy="5.2" r="1.6" fill="#FFFFFF" />
          <circle cx="27" cy="5.2" r="1.05" fill="#CC142B" />
          <circle cx="31.5" cy="9.6" r="1.5" fill="#FFFFFF" />
          <circle cx="31.5" cy="9.6" r="0.95" fill="#CC142B" />
          <circle cx="23.2" cy="10.8" r="1.5" fill="#FFFFFF" />
          <circle cx="23.2" cy="10.8" r="0.95" fill="#CC142B" />
          <circle cx="27.2" cy="18.2" r="1.7" fill="#FFFFFF" />
          <circle cx="27.2" cy="18.2" r="1.15" fill="#CC142B" />
        </svg>
      );

    case "PAK":
      return (
        <svg viewBox="0 0 36 24" aria-hidden="true" className="h-full w-full">
          <rect width="36" height="24" fill="#01411C" />
          <rect width="9.5" height="24" fill="#FFFFFF" />
          {/* Crescent */}
          <circle cx="23" cy="12" r="5.6" fill="#FFFFFF" />
          <circle cx="24.9" cy="10.6" r="4.9" fill="#01411C" />
          {/* Star */}
          <polygon
            points="26.8,7.1 27.4,8.9 29.3,8.9 27.7,10 28.3,11.8 26.8,10.7 25.3,11.8 25.9,10 24.3,8.9 26.2,8.9"
            fill="#FFFFFF"
          />
        </svg>
      );

    case "BAN":
      return (
        <svg viewBox="0 0 36 24" aria-hidden="true" className="h-full w-full">
          <rect width="36" height="24" fill="#006A4E" />
          <circle cx="16" cy="12" r="6" fill="#F42A41" />
        </svg>
      );

    case "IRE":
      return (
        <svg viewBox="0 0 36 24" aria-hidden="true" className="h-full w-full">
          <rect width="12" height="24" x="0" fill="#169B62" />
          <rect width="12" height="24" x="12" fill="#FFFFFF" />
          <rect width="12" height="24" x="24" fill="#FF883E" />
        </svg>
      );

    case "SL":
      return (
        <svg viewBox="0 0 36 24" aria-hidden="true" className="h-full w-full">
          <rect width="36" height="24" fill="#FFBE29" />
          <rect x="2" y="2" width="5.5" height="20" fill="#00534E" />
          <rect x="7.5" y="2" width="5.5" height="20" fill="#EB7400" />
          <rect x="14.5" y="2" width="19.5" height="20" fill="#8D153A" />
        </svg>
      );

    default:
      return null;
  }
}

export function TeamFlag({
  code,
  name,
  size = "sm",
  className,
}: {
  code: string;
  name?: string;
  size?: TeamFlagSize;
  className?: string;
}) {
  const normalized = code.trim().toUpperCase();
  const svg = renderFlagSvg(normalized);

  if (!svg) {
    return (
      <span
        aria-label={name ? `${name} flag` : normalized}
        className={cn(
          "inline-flex shrink-0 items-center justify-center border border-border bg-surface-elevated font-mono text-[9px] font-bold uppercase text-foreground-muted",
          SIZE_CLASSES[size],
          className
        )}
      >
        {normalized.slice(0, 3)}
      </span>
    );
  }

  return (
    <span
      role="img"
      aria-label={name ? `${name} flag` : `${normalized} flag`}
      className={cn(
        "inline-flex shrink-0 overflow-hidden bg-surface-elevated ring-1 ring-inset ring-black/15 dark:ring-white/20",
        SIZE_CLASSES[size],
        className
      )}
    >
      {svg}
    </span>
  );
}
