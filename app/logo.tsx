// HydroSense logo: a water drop holding two leaves. app/icon.svg is the same drawing for the browser tab.
export default function Logo({ size = 48, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} role="img" aria-label="HydroSense" className={`block shrink-0 ${className}`}>
      <rect width="48" height="48" rx="12" fill="#2f5d3a" />
      <path d="M24 7.5C24 7.5 12 20 12 28.5a12 12 0 0 0 24 0C36 20 24 7.5 24 7.5Z" fill="#fff" />
      <path d="M23.2 35.5C17.6 34.6 15.6 30.2 16.2 25.2C21.4 25.6 24 29.6 23.2 35.5Z" fill="#7cb342" />
      <path d="M24.8 35.5C24 27.6 27 22.4 32 20.6C34.2 27.4 31.4 33.6 24.8 35.5Z" fill="#4f8a2f" />
    </svg>
  );
}
