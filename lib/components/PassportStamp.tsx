import { CATEGORY_ICON } from "@/lib/categories";
import { LandmarkCategory } from "@/lib/types";

// An ink stamp for one landmark: a double ring with the landmark's name
// around the category icon, in the colour it's given.
export function PassportStamp({
  name,
  city,
  category,
  date,
  color = "#0B5D48",
  size = 132,
  className = "",
  faded = false,
}: {
  name: string;
  city: string;
  category: LandmarkCategory;
  date?: string;
  color?: string;
  size?: number;
  className?: string;
  // An empty slot for a landmark not yet visited.
  faded?: boolean;
}) {
  const Icon = CATEGORY_ICON[category];
  return (
    <div
      className={`relative flex shrink-0 flex-col items-center justify-center rounded-full text-center ${className}`}
      style={{
        width: size,
        height: size,
        color: faded ? "var(--brand-line)" : color,
        border: `3px ${faded ? "dashed" : "solid"} currentColor`,
        boxShadow: faded ? undefined : "inset 0 0 0 4px var(--surface), inset 0 0 0 6px currentColor",
        background: faded ? "transparent" : `${color}0D`,
        // A little unevenness, like real ink.
        filter: faded ? undefined : "drop-shadow(0 1px 0 rgba(0,0,0,0.06))",
      }}
    >
      <Icon size={size * 0.2} strokeWidth={2.2} />
      <span
        className="mt-1 line-clamp-2 px-3 font-black leading-tight"
        style={{ fontSize: Math.max(10, size * 0.1), color: faded ? "var(--text-muted)" : color }}
      >
        {name}
      </span>
      <span className="mt-0.5 font-bold opacity-80" style={{ fontSize: Math.max(8, size * 0.075) }}>
        {city}
      </span>
      {date && (
        <span className="mt-0.5 font-semibold tracking-wider opacity-70" style={{ fontSize: Math.max(8, size * 0.07) }}>
          {date}
        </span>
      )}
    </div>
  );
}
