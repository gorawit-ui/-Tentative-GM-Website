// A09 — line icons drawn as in the Part 5 prototype (24px grid, stroke = currentColor); always next to a
// text label or with an accessible name on the control (Part 3 §0.1: icon/text with colour).
const PATHS = {
  home: <path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z" />,
  list: (
    <>
      <rect x="5" y="4" width="15" height="17" rx="2" />
      <path d="M9 3h7v4H9zM9 11h7M9 15h5" />
    </>
  ),
  repair: <path d="m14 6 4 4m-9 2-6 6a2.1 2.1 0 0 0 3 3l6-6M14 3a6 6 0 0 0-6 8l5 5a6 6 0 0 0 8-6l-4 3-4-4 3-4Z" />,
  board: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16M15 4v16M5.5 8h1M11.5 8h1M17.5 8h1" />
    </>
  ),
  building: (
    <>
      <rect x="4" y="5" width="16" height="16" rx="1" />
      <path d="M4 9h16M9 13h.01M15 13h.01M10 21v-4h4v4" />
    </>
  ),
  users: <path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6M18 15a5 5 0 0 1 3 4v2M12 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />,
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="m16 16 5 5" />
    </>
  ),
  filter: <path d="M3 5h18l-7 8v6l-4 2v-8Z" />,
  'chevron-down': <path d="m6 9 6 6 6-6" />,
  refresh: <path d="M20 11a8 8 0 0 0-14.3-4L3 9.5M3 4v5.5h5.5M4 13a8 8 0 0 0 14.3 4l2.7-2.5M21 20v-5.5h-5.5" />,
  plus: <path d="M12 5v14M5 12h14" />,
  logout: <path d="M10 3H4v18h6M14 8l5 4-5 4M8 12h11" />,
  menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  location: (
    <>
      <path d="M20 10c0 6-8 11-8 11S4 16 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  qr: <path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h3v3h3v3h-6z" />,
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  file: <path d="M14 3H5v18h14V8ZM14 3v6h5M8 13h8M8 17h6" />,
  phone: <path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2" />,
  back: <path d="m15 5-7 7 7 7" />,
  check: <path d="m5 12 5 5 9-10" />,
  bell: <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" />,
  pulse: <path d="M3 12h4l3-7 4 14 3-7h4" />,
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  lock: (
    <>
      <rect x="5" y="10" width="14" height="11" rx="2" />
      <path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" />
    </>
  ),
  // U01: status and SLA shapes (component spec “Icon naming”); the ring is the same circle in all of them.
  'circle-dashed': <circle cx="12" cy="12" r="9" strokeDasharray="3.6 3.47" />,
  'loader-circle': <path d="M21 12a9 9 0 1 1-6.2-8.56" />,
  hourglass: <path d="M6 3h12M6 21h12M8 3v4l4 5 4-5V3M8 21v-4l4-5 4 5v4" />,
  'circle-pause': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M10 9v6M14 9v6" />
    </>
  ),
  'circle-check': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m8.5 12 2.5 2.5 4.5-5" />
    </>
  ),
  'circle-x': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m9 9 6 6M15 9l-6 6" />
    </>
  ),
  'circle-alert': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7.5v5M12 16v.01" />
    </>
  ),
  'circle-minus': (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M8 12h8" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  'clock-alert': <path d="M12 7v5l3 2M21 11.5A9 9 0 1 0 16 20M20.5 15v3M20.5 21v.01" />,
  pause: <path d="M9 6v12M15 6v12" />,
  // Job Card Round 2 (D-TP-49).
  'triangle-alert': <path d="M10.3 4 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 4a2 2 0 0 0-3.4 0ZM12 9.5v4M12 17v.01" />,
  user: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4.5 21a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  more: <path d="M5 12h.01M12 12h.01M19 12h.01" />,
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({ name }: { readonly name: IconName }) {
  return (
    <svg className="gm-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  );
}
