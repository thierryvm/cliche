/**
 * Custom geometric studio brand mark for Cliché: a dark obsidian squircle
 * housing electric-cyan precision viewfinder brackets and an aperture prism.
 */

interface BrandLogoProps {
  readonly size?: number;
}

export default function BrandLogo({ size = 24 }: BrandLogoProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      style={{ display: 'block', flex: 'none' }}
    >
      <defs>
        <linearGradient id="cliche-bg" x1="2" y1="2" x2="30" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#172030" />
          <stop offset="100%" stopColor="#0a0e14" />
        </linearGradient>
        <linearGradient id="cliche-accent" x1="7" y1="7" x2="25" y2="25" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#7dd3fc" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="30" height="30" rx="8" fill="url(#cliche-bg)" stroke="#38bdf8" strokeOpacity="0.45" strokeWidth="1.2" />
      <path
        d="M8.5 12V9.5A1 1 0 0 1 9.5 8.5H12M20 8.5H22.5A1 1 0 0 1 23.5 9.5V12M23.5 20V22.5A1 1 0 0 1 22.5 23.5H20M12 23.5H9.5A1 1 0 0 1 8.5 22.5V20"
        stroke="url(#cliche-accent)"
        strokeWidth="2.1"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="16" r="4.2" stroke="#f8fafc" strokeWidth="1.8" />
      <circle cx="16" cy="16" r="1.6" fill="#38bdf8" />
    </svg>
  );
}
