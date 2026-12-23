"use client";

/**
 * Ollin ring mark — a forest-green ring with a diagonal cut-out at the
 * bottom-left and a bright green dot in the centre. Pure SVG so it stays
 * crisp at any size and inherits the surrounding text colour.
 *
 * The ring is drawn as a single arc with round caps, so both ends of the
 * cut-out are rounded instead of squared off.
 */
const VIEW = 24;
const RING_RADIUS = 9.2;
const RING_WIDTH = 3.4;
const DOT_RADIUS = 3.6;
/** Cut-out centre, in SVG degrees (0 = right, 90 = down). */
const GAP_CENTER = 134;
/** Angular width of the cut-out, before the round caps eat into it. */
const GAP_SPAN = 52;

/** One arc around the circle, leaving the cut-out between its two ends. */
function ringArc(radius: number, gapCenter: number, gapSpan: number): string {
  const point = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    const x = VIEW / 2 + radius * Math.cos(rad);
    const y = VIEW / 2 + radius * Math.sin(rad);
    return `${x.toFixed(3)} ${y.toFixed(3)}`;
  };
  const start = gapCenter + gapSpan / 2;
  const end = gapCenter - gapSpan / 2 + 360;
  return `M ${point(start)} A ${radius} ${radius} 0 1 1 ${point(end)}`;
}

export function BrandMark({ className = "", onDark = false }: { className?: string; onDark?: boolean }) {
  return (
    <span className={`brand-mark ${className}`} aria-hidden>
      <svg width="34" height="34" viewBox={`0 0 ${VIEW} ${VIEW}`} fill="none" xmlns="http://www.w3.org/2000/svg">
        <path
          d={ringArc(RING_RADIUS, GAP_CENTER, GAP_SPAN)}
          fill="none"
          stroke="currentColor"
          strokeWidth={RING_WIDTH}
          strokeLinecap="round"
        />
        <circle cx={VIEW / 2} cy={VIEW / 2} r={DOT_RADIUS} fill={onDark ? "#7FE0A6" : "#3CC46F"} />
      </svg>
    </span>
  );
}

/** Brand lockup: the ring mark, the name "Ollin", and the small tagline
 *  "@FAWOHODIE" tucked under the name beside the lower part of the mark. */
export function Brand({ wordClassName = "" }: { wordClassName?: string }) {
  return (
    <span className="inline-flex items-center">
      <BrandMark />
      <span className="brand-stack">
        <span className={`brand-word ${wordClassName}`.trim()}>Ollin</span>
        <span className="brand-tagline">@FAWOHODIE</span>
      </span>
    </span>
  );
}

/** Fawhodie emblem with "FAWOHODIE" set beneath it at the same width
 *  as the emblem, with a clear gap between them. The emblem takes the
 *  lockup colour; the word is grey (set by `.fawhodie-lockup text`).
 *  No tagline or border is included. */
export function FawhodieLockup({ className = "" }: { className?: string }) {
  return (
    <span className={`fawhodie-lockup ${className}`.trim()} role="img" aria-label="Fawhodie">
      <svg viewBox="0 0 450 492" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        <path
          fill="currentColor"
          fillRule="evenodd"
          d="M292.9 214.2 L303.3 218.1 L316.3 224.6 L339.7 238.8 L357 252.7 L366.5 261.8 L367.8 264.4 L373.4 269.1 L382.1 280.8 L387.7 286.4 L389.4 291.2 L392 293.4 L401.5 311.1 L407.6 325.4 L414.1 344.9 L417.5 359.6 L417.1 362.6 L328.4 362.6 L278.2 314.1 L269.1 304.2 L263.5 299.9 L247.5 283.4 L242.3 279.5 L225 262.6 L213.8 273 L209.4 278.2 L202.9 283 L183.9 301.2 L176.5 309.4 L171.3 313.3 L146.7 337.9 L133.3 349.6 L120.7 362.6 L32.5 362.6 L31.6 361.7 L31.6 357.8 L32.9 355.7 L35.5 343.1 L40.7 327.5 L52.4 302.9 L62.3 286.9 L74 273.5 L75.3 270.9 L82.2 264.8 L86.5 257.9 L95.2 251.8 L107.7 240.6 L128.1 227.6 L142.8 220.2 L167.9 210.7 L189.5 205.5 L215.5 202.5 L233.7 202.5 L257.9 205.1 L276.1 209 Z M110.3 344 L111.6 344 L115.5 340.5 L122 333.6 L136.3 321.1 L141.5 315 L150.6 307.6 L177.8 280.4 L224.1 236.7 L226.3 237.1 L230.6 241 L248.4 259.2 L254.9 264.4 L337.1 344 L393.3 344 L393.3 342.7 L388.1 327.5 L379.9 311.1 L369.1 294.7 L358.3 281.2 L346.6 269.1 L327.5 253.6 L316.3 246.2 L301.6 238.4 L278.2 229.3 L253.6 223.3 L231.9 220.7 L218.5 220.7 L196.9 223.3 L183.9 225.9 L164.4 231.9 L147.1 239.3 L129.8 248.8 L115.1 259.2 L106.4 266.5 L87.8 285.6 L77 299.4 L68.8 312.8 L60.6 330.6 L56.2 344 Z M308.9 211.2 L285.1 202.1 L267.8 197.7 L258.3 196.9 L256.6 196.4 L256.6 195.6 L262.2 193.4 L280.8 190 L298.1 184.3 L322.4 173.5 L344.4 159.7 L361.7 145.8 L368.7 138.5 L376.4 132 L395.9 108.2 L403.3 96.5 L413.7 76.6 L423.6 49.3 L427.9 30.3 L429.2 19.5 L326.7 19.5 L302 43.7 L298.6 45.9 L298.6 46.7 L289.9 54.1 L280.4 64 L276.9 66.2 L270.9 73.1 L245.3 96.5 L239.7 103 L225 115.5 L200.8 92.6 L194.3 85.2 L189.5 81.8 L185.2 76.6 L166.6 60.1 L124.6 19.5 L21.2 19 L23.4 34.2 L27.7 50.6 L32.9 66.2 L38.5 79.2 L54.5 106.9 L64.5 120.7 L67.9 123.8 L73.6 131.1 L94.3 150.6 L96.5 151.4 L109 161.8 L131.1 175.2 L149.7 183.5 L165.7 189.1 L190.8 194.7 L192.1 194.3 L193.8 195.1 L193.8 196 L182.6 197.3 L158.8 204.2 L132 215.5 L128.1 218.5 L117.7 223.3 L100.8 235 L87.8 245.8 L69.2 263.9 L47.2 293.4 L35.9 315 L29.4 331.4 L24.2 348.8 L21.2 363 L20.8 371.7 L123.3 371.7 L161 336.2 L187.4 309.8 L224.6 275.6 L248.4 296.8 L325.4 371.7 L428.4 371.7 L427.5 361.3 L425.3 350.9 L421.9 337.9 L414.5 316.7 L402.8 293.8 L384.7 268.3 L372.1 254.9 L348.3 234.1 L329.3 221.1 Z M60.1 144.1 L48.5 131.1 L35 112.5 L22.9 90.9 L15.6 74 L9.1 54.5 L3.5 31.2 L0 5.2 L0.9 0 L132.4 0.4 L224.6 88.7 L227.2 87.8 L233.7 81.8 L318 0.4 L449.6 0 L450 14.7 L449.1 21.6 L447 34.6 L440.9 57.5 L432.7 80.9 L425.8 95.6 L416.7 111.6 L404.6 128.9 L394.2 140.2 L392.5 143.2 L370.4 164.4 L348.3 180.4 L335.8 187.8 L320.6 195.1 L321.5 196.4 L334.9 202.5 L351.8 212.9 L366.1 223.7 L373.4 231.1 L379 234.5 L399.8 256.2 L411.9 272.2 L427.1 299 L439.6 330.1 L445.2 351.8 L448.3 369.1 L449.6 390.7 L317.2 390.7 L302.9 376.4 L296.8 371.7 L283.8 357.8 L253.6 329.3 L235.4 310.7 L225.4 302 L223.7 302 L212.9 312 L176.1 348.8 L161 362.2 L151.9 371.7 L143.7 378.2 L131.5 390.7 L0 390.7 L0 373 L4.3 348.8 L9.1 330.6 L21.2 301.2 L30.3 284.7 L42.8 265.7 L60.6 244.9 L76.2 230.2 L87.8 220.7 L116 202.1 L125.9 197.3 L129.8 196.4 L128.1 193.8 L118.1 189.5 L108.6 183.9 L84.8 167.5 L67.1 151.9 Z M177.8 82.6 L225 127.6 L226.3 127.6 L230.2 122.9 L242.3 112.5 L329.3 28.6 L417.5 28.1 L418.4 29 L414.1 49.8 L408.9 64.9 L402.8 78.8 L389.4 102.1 L375.6 119.4 L369.5 125 L365.6 130.2 L343.6 149.3 L334 154.9 L325 161.8 L296.4 175.7 L269.6 183.5 L239.3 187.8 L211.6 187.8 L189.5 185.2 L170 180.9 L147.1 172.6 L122 159.2 L96.5 140.2 L79.6 124.2 L73.6 116 L69.2 112.1 L67.5 108.2 L63.2 103.4 L47.2 76.2 L36.3 46.7 L33.3 32.9 L33.3 28.1 L121.2 28.1 Z M185.2 116.4 L130.7 63.2 L112.5 46.7 L56.7 47.2 L63.6 66.2 L77.9 90.9 L91.3 108.2 L104.7 122 L116.4 132 L126.8 139.8 L139.3 147.1 L166.2 159.7 L196 167.5 L215.5 169.6 L239.3 169.2 L255.3 167 L275.2 162.7 L290.3 157.5 L301.6 152.3 L326.2 138 L335.3 130.2 L341.4 126.3 L357.4 110.3 L372.1 92.6 L380.8 79.2 L389 63.2 L394.6 47.2 L337.9 47.2 L225.4 154.5 Z"
        />
        <text
          x="225"
          y="486"
          textAnchor="middle"
          textLength="450"
          lengthAdjust="spacing"
          fontSize="74"
          fontWeight="800"
          fill="currentColor"
        >
          FAWOHODIE
        </text>
      </svg>
    </span>
  );
}

export function BrandSpinner({ className = "" }: { className?: string }) {
  const radius = 8.8;
  const width = 2.9;

  return (
    <span className={`brand-spinner ${className}`} role="status" aria-label="Loading">
      <svg viewBox={`0 0 ${VIEW} ${VIEW}`} fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
        {/* Only the notched ring turns; the centre dot bounces inside it under
            gravity, so the mark reads as the logo spinning around its core. */}
        <g className="brand-spinner-ring">
          <path
            d={ringArc(radius, 133, 59)}
            fill="none"
            stroke="currentColor"
            strokeWidth={width}
            strokeLinecap="round"
            opacity="0.9"
          />
        </g>
        <g className="brand-spinner-dot">
          <circle cx={VIEW / 2} cy={VIEW / 2} r={3.2} fill="#3CC46F" />
        </g>
      </svg>
    </span>
  );
}
