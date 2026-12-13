import type { SVGProps } from "react";

// 1.5px stroke at 16px matches the 400-500 weight of the interface text.
const base: SVGProps<SVGSVGElement> = {
  width: 16, height: 16, viewBox: "0 0 16 16", fill: "none",
  stroke: "currentColor", strokeWidth: 1.5, strokeLinecap: "round",
  strokeLinejoin: "round", "aria-hidden": true,
};

export const IconPlus = () => (
  <svg {...base}><path d="M8 3.25v9.5M3.25 8h9.5" /></svg>
);
export const IconPanel = () => (
  <svg {...base}><rect x="2.25" y="3" width="11.5" height="10" rx="2" /><path d="M6.25 3v10" /></svg>
);
export const IconRefresh = () => (
  <svg {...base}><path d="M13 8a5 5 0 1 1-1.6-3.7" /><path d="M13 2.75v2.5h-2.5" /></svg>
);
export const IconChevron = () => (
  <svg {...base} width={12} height={12}><path d="m4 6 4 4 4-4" /></svg>
);
export const IconClose = () => (
  <svg {...base} width={14} height={14}><path d="m4 4 8 8M12 4l-8 8" /></svg>
);
export const IconTrash = () => (
  <svg {...base} width={14} height={14}>
    <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.5 8h6l.5-8" />
  </svg>
);
export const IconCheck = () => (
  <svg {...base} width={14} height={14}><path d="m3.5 8.5 3 3 6-6.5" /></svg>
);
export const IconUp = () => (
  <svg {...base} strokeWidth={1.75}><path d="M8 13V3.5M3.75 7.5 8 3.25l4.25 4.25" /></svg>
);
export const IconStop = () => (
  <svg {...base} fill="currentColor" stroke="none"><rect x="4" y="4" width="8" height="8" rx="1.5" /></svg>
);

/** Filled when the model is resident in memory, hollow when it is only on disk. */
export function Lamp({ on }: { on: boolean }) {
  return <span className={on ? "lamp on" : "lamp"} role="img" aria-label={on ? "Loaded in memory" : "Not loaded"} />;
}

export function Spinner() {
  return (
    <svg className="spin" width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden>
      <circle cx="7" cy="7" r="5.25" stroke="currentColor" strokeOpacity=".2" strokeWidth="1.5" />
      <path d="M7 1.75a5.25 5.25 0 0 1 5.25 5.25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
