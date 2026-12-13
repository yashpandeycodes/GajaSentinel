interface SentinelLoaderProps {
  title?: string;
  subtitle?: string;
  fullScreen?: boolean;
}

/**
 * Branded GAJASENTINEL loader featuring the sculpted elephant guardian emblem
 * inside a sweeping geofence radar medallion. Adapts smoothly between the
 * Ivory & Forest light theme and the Dark Canopy theme via `.gs-loader-*` tokens.
 */
export function SentinelLoader({
  title = "GAJASENTINEL",
  subtitle,
  fullScreen = true,
}: SentinelLoaderProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      aria-label={subtitle ? `${title}: ${subtitle}` : title}
      className={`gs-loader-stage relative overflow-hidden flex flex-col items-center justify-center px-6 text-center ${
        fullScreen
          ? "min-h-screen w-full"
          : "min-h-[400px] w-full rounded-2xl border border-border py-12 shadow-2xl"
      }`}
    >
      {/* Subtle Ambient Canopy Glow */}
      <div
        aria-hidden="true"
        className="gs-loader-glow pointer-events-none absolute h-[400px] w-[400px] rounded-full blur-3xl opacity-45"
      />

      {/* Sleek Outer Frame Brackets */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-5 sm:inset-8"
      >
        <span className="gs-loader-bracket absolute left-0 top-0 h-5 w-5 border-l-2 border-t-2 rounded-tl-sm" />
        <span className="gs-loader-bracket absolute right-0 top-0 h-5 w-5 border-r-2 border-t-2 rounded-tr-sm" />
        <span className="gs-loader-bracket absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 rounded-bl-sm" />
        <span className="gs-loader-bracket absolute bottom-0 right-0 h-5 w-5 border-b-2 border-r-2 rounded-br-sm" />
      </div>

      {/* Centered Emblem & Minimal Wordmark */}
      <div className="relative z-10 flex flex-col items-center gap-6">
        <div className="relative flex h-56 w-56 items-center justify-center">
          {/* Concentric Expanding Geofence Pulses */}
          <span
            aria-hidden="true"
            className="gs-animate-geofence absolute inset-2 rounded-full border border-primary/35"
          />
          <span
            aria-hidden="true"
            className="gs-animate-geofence-delayed absolute inset-2 rounded-full border border-warning/35"
          />

          {/* Sweeping Conic Radar Beam */}
          <div
            aria-hidden="true"
            className="gs-animate-radar-sweep gs-loader-radar-beam absolute inset-4 rounded-full opacity-60"
          />

          {/* Sculpted Sentinel Medallion */}
          <div className="gs-loader-medallion relative flex h-44 w-44 items-center justify-center rounded-full border">
            <svg
              width="154"
              height="154"
              viewBox="0 0 180 180"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              className="overflow-visible"
            >
              <defs>
                <linearGradient id="gsIvoryGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#FFF5D6" />
                  <stop offset="100%" stopColor="#E6A93B" />
                </linearGradient>
                <linearGradient
                  id="gsHeadGrad"
                  x1="90"
                  y1="30"
                  x2="90"
                  y2="148"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#2E6F50" />
                  <stop offset="100%" stopColor="#173828" />
                </linearGradient>
                <linearGradient
                  id="gsEarGrad"
                  x1="30"
                  y1="45"
                  x2="150"
                  y2="120"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#23543C" />
                  <stop offset="100%" stopColor="#132D20" />
                </linearGradient>
              </defs>

              {/* Outer Geospatial Survey Ring */}
              <g className="gs-animate-radar">
                <circle
                  cx="90"
                  cy="90"
                  r="82"
                  stroke="#568C6D"
                  strokeWidth="1.25"
                  strokeDasharray="5 7"
                  opacity="0.7"
                />
                <path
                  d="M90 3V11M90 169V177M3 90H11M169 90H177"
                  stroke="#8DAA91"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="90" cy="8" r="3.5" fill="#4ADE80" />
              </g>

              {/* Inner Perimeter Ring */}
              <circle
                cx="90"
                cy="90"
                r="64"
                stroke="#3A6B52"
                strokeWidth="1.2"
                opacity="0.55"
              />

              {/* Left & Right Sculpted Elephant Ears */}
              <path
                d="M64 56C47 45 27 52 24 72C21 90 31 114 48 117C57 119 63 111 66 102"
                fill="url(#gsEarGrad)"
                stroke="#76B08E"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M116 56C133 45 153 52 156 72C159 90 149 114 132 117C123 119 117 111 114 102"
                fill="url(#gsEarGrad)"
                stroke="#76B08E"
                strokeWidth="2.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M52 68C40 69 34 78 36 90M128 68C140 69 146 78 144 90"
                stroke="#4D8264"
                strokeWidth="1.5"
                strokeLinecap="round"
              />

              {/* Sculpted Elephant Cranium & Trunk */}
              <path
                d="M62 63C62 45 74 35 90 35C106 35 118 45 118 63V88C118 100 111 110 102 115L99 135C98 144 103 149 110 147C115 145 117 140 116 135"
                fill="url(#gsHeadGrad)"
                stroke="#BCE3CA"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="gs-animate-elephant-trace"
              />
              <path
                d="M62 88C62 100 69 110 78 115L81 138C82 151 94 157 107 154C118 151 124 142 122 132"
                stroke="#BCE3CA"
                strokeWidth="2.6"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="gs-animate-elephant-trace"
              />

              {/* Trunk Ridges */}
              <path
                d="M84 98H96M85 109H95M86 120H94"
                stroke="#7EC49B"
                strokeWidth="1.5"
                strokeLinecap="round"
                opacity="0.8"
              />

              {/* Twin Curved Ivory Tusks */}
              <path
                d="M73 103C61 112 55 126 62 139C66 131 70 122 77 115"
                fill="url(#gsIvoryGrad)"
                stroke="#FFF6DC"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
              <path
                d="M107 103C119 112 125 126 118 139C114 131 110 122 103 115"
                fill="url(#gsIvoryGrad)"
                stroke="#FFF6DC"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />

              {/* Forehead Crest Beacon */}
              <path
                d="M90 46L97 56L90 66L83 56Z"
                fill="#0D1A14"
                stroke="#4ADE80"
                strokeWidth="1.8"
              />
              <circle
                cx="90"
                cy="56"
                r="2.8"
                fill="#4ADE80"
                className="gs-animate-beacon"
              />

              {/* Glowing Sentinel Eyes */}
              <circle cx="74" cy="75" r="3" fill="#E9F7EE" />
              <circle cx="106" cy="75" r="3" fill="#E9F7EE" />
              <circle cx="74" cy="75" r="1.4" fill="#22C55E" />
              <circle cx="106" cy="75" r="1.4" fill="#22C55E" />
            </svg>
          </div>
        </div>

        {/* Clean Wordmark Only */}
        {fullScreen ? (
          <h1 className="gs-loader-wordmark font-sans text-[12px] font-semibold uppercase tracking-[0.32em]">
            {title}
          </h1>
        ) : (
          <span className="gs-loader-wordmark font-sans text-[12px] font-semibold uppercase tracking-[0.32em]">
            {title}
          </span>
        )}
      </div>
    </div>
  );
}
