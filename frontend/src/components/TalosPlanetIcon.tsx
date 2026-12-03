export function TalosPlanetIcon({ className = 'h-9 w-9 text-white' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="Talos-II Emblem"
    >
      {/* Back orbital arc */}
      <path
        d="M12.5 39.8C7.6 37.9 5.5 34.4 7.7 30.2C10.9 24.3 24.1 19.3 37.6 19.2C47.7 19.1 55.2 21.8 56.9 25.9"
        stroke="currentColor"
        strokeOpacity="0.48"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      {/* Talos primary planet sphere + subtle crescent cutout */}
      <circle cx="31.5" cy="32" r="13.5" fill="currentColor" />
      <path
        d="M36.5 20.1C40.1 22.8 42.3 27.3 41.9 32.3C41.4 39.2 35.6 44.7 28.6 44.9C30.1 45.3 31.6 45.5 33.1 45.4C40.4 44.6 45.9 38.2 45.1 30.9C44.5 26 41 21.9 36.5 20.1Z"
        fill="#15161B"
        fillOpacity="0.34"
      />
      {/* Front tilted orbital ring */}
      <path
        d="M57.1 26.8C58.6 31.2 49.4 38.4 35.7 42.5C21.8 46.6 9.8 45.9 7.6 40.9"
        stroke="currentColor"
        strokeWidth="3.8"
        strokeLinecap="round"
      />
      {/* Orbiting Talos-II moon */}
      <circle cx="48.5" cy="18.5" r="3.6" fill="currentColor" />
    </svg>
  );
}
