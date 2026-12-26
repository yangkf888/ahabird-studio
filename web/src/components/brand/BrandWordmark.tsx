import { useId } from "react";
import { useUiTheme } from "../../app/ui/UiPreferencesProvider";
import { publicAsset } from "../../lib/assets";
import { BRAND_NAME, BRAND_WORDMARK_PATH, BRAND_ZH_NAME } from "../../lib/brand";

export function BrandWordmark() {
  const theme = useUiTheme();
  const id = useId();
  const darkInkId = `wordmark-dark-${id}`;
  const eyeId = `wordmark-eye-${id}`;
  const src = publicAsset(BRAND_WORDMARK_PATH);
  return <span className="studio-brand-wordmark" aria-hidden="true">
    <span className="studio-brand-name studio-brand-name--art">
      {BRAND_ZH_NAME}
      {/* Display the approved artwork inside its transparent margins without resampling it. */}
      <svg viewBox="105 43 1834 649" focusable="false" aria-hidden="true">
        {theme === "dark" ? <defs>
          {/* Lift neutral ink while retaining the original blue/orange accents. */}
          <filter id={darkInkId} colorInterpolationFilters="sRGB">
            <feColorMatrix in="SourceGraphic" type="matrix" result="warm"
              values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1 0 -1 0 0" />
            <feColorMatrix in="SourceGraphic" type="matrix" result="cool"
              values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  -1 0 1 0 0" />
            <feComposite in="warm" in2="cool" operator="arithmetic" k2={1} k3={1} result="chroma" />
            <feComponentTransfer in="chroma" result="accentMask">
              <feFuncA type="linear" slope={20} intercept={-2} />
            </feComponentTransfer>
            <feComponentTransfer in="SourceGraphic" result="cleanAlpha">
              <feFuncA type="linear" slope={1.04} intercept={-0.04} />
            </feComponentTransfer>
            <feFlood floodColor="#edf0f4" result="lightColor" />
            <feComposite in="lightColor" in2="cleanAlpha" operator="in" result="lightInk" />
            <feComposite in="SourceGraphic" in2="accentMask" operator="in" result="accents" />
            <feMerge><feMergeNode in="lightInk" /><feMergeNode in="accents" /></feMerge>
          </filter>
          {/* The isolated eye keeps its black pupil and white highlight in either theme. */}
          <clipPath id={eyeId}><rect x={1556} y={257} width={103} height={107} /></clipPath>
        </defs> : null}
        <image href={src} width={2039} height={771}
          filter={theme === "dark" ? `url(#${darkInkId})` : undefined} />
        {theme === "dark" ? <image href={src} width={2039} height={771} clipPath={`url(#${eyeId})`} /> : null}
      </svg>
    </span>
    <span className="studio-brand-english">{BRAND_NAME}</span>
  </span>;
}
