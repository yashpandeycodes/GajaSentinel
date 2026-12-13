import { ImageResponse } from "next/og";

export const size = {
  width: 180,
  height: 180,
};

export const contentType = "image/png";

/**
 * Generates the high-resolution GAJASENTINEL elephant guardian PNG icon for Apple/PWA contexts.
 */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#09120E",
          borderRadius: 40,
          border: "4px solid #3E8E63",
        }}
      >
        <svg
          width="148"
          height="148"
          viewBox="0 0 180 180"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <circle
            cx="90"
            cy="90"
            r="78"
            stroke="#568C6D"
            strokeWidth="2"
            opacity="0.7"
          />
          <circle cx="90" cy="12" r="5" fill="#4ADE80" />
          <path
            d="M64 56C47 45 27 52 24 72C21 90 31 114 48 117C57 119 63 111 66 102"
            fill="#1B422F"
            stroke="#76B08E"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M116 56C133 45 153 52 156 72C159 90 149 114 132 117C123 119 117 111 114 102"
            fill="#1B422F"
            stroke="#76B08E"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M62 63C62 45 74 35 90 35C106 35 118 45 118 63V88C118 100 111 110 102 115L99 135C98 144 103 149 110 147C115 145 117 140 116 135"
            fill="#245C43"
            stroke="#BCE3CA"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M62 88C62 100 69 110 78 115L81 138C82 151 94 157 107 154C118 151 124 142 122 132"
            stroke="#BCE3CA"
            strokeWidth="4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M73 103C61 112 55 126 62 139C66 131 70 122 77 115"
            fill="#F3CA6E"
            stroke="#FFF6DC"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M107 103C119 112 125 126 118 139C114 131 110 122 103 115"
            fill="#F3CA6E"
            stroke="#FFF6DC"
            strokeWidth="2.4"
            strokeLinejoin="round"
          />
          <path
            d="M90 45L98 56L90 67L82 56Z"
            fill="#0D1A14"
            stroke="#4ADE80"
            strokeWidth="2.5"
          />
          <circle cx="90" cy="56" r="3.6" fill="#4ADE80" />
          <circle cx="74" cy="75" r="4" fill="#E9F7EE" />
          <circle cx="106" cy="75" r="4" fill="#E9F7EE" />
          <circle cx="74" cy="75" r="2" fill="#22C55E" />
          <circle cx="106" cy="75" r="2" fill="#22C55E" />
        </svg>
      </div>
    ),
    {
      ...size,
    }
  );
}
