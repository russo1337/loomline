const paths: Record<string, string> = {
  schedule: "M3 5h8M7 10h10M12 15h8",
  people:
    "M14 18v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2 M12 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0 M16 4a3 3 0 0 1 0 6m1 3a4 4 0 0 1 4 4",
  network: "M2 8h5v5H2z M15 2h5v5h-5z M15 14h5v5h-5z M7 10h4V4h4m-4 6v6h4",
  report: "M4 2h10l4 4v13H4z M7 14v-3m4 3V7m4 7v-5",
  settings: "M3 6h16M3 15h16 M7 3v6m8 3v6",
  save: "M3 3h12l4 4v12H3z M7 3v6h8V3M7 19v-6h8v6",
  open: "M2 6V4h7l2 3h8v2M2 9h19l-3 9H4z",
  plus: "M10 3v14M3 10h14",
  undo: "M8 4 3 9l5 5M3 9h9a6 6 0 0 1 6 6",
  redo: "m13 4 5 5-5 5m5-5h-9a6 6 0 0 0-6 6",
  panel: "M2 3h17v15H2z M13 3v15",
  left: "m13 4-6 6 6 6",
  right: "m7 4 6 6-6 6",
  check: "m3 10 5 5L18 4",
  clock: "M19 10a9 9 0 1 1-18 0 9 9 0 0 1 18 0 M10 4v6l4 2",
  file: "M4 2h9l5 5v12H4z M13 2v6h5",
  search: "M15 8a7 7 0 1 1-14 0 7 7 0 0 1 14 0 M13 13l6 6",
  down: "m4 7 6 6 6-6",
  close: "m4 4 12 12M16 4 4 16",
  flag: "M4 20V3c5-4 9 4 14 0v10c-5 4-9-4-14 0",
  trash: "M3 5h15M7 5V2h7v3M5 5l1 14h9l1-14",
  list: "M3 5h14M3 10h11M3 15h8",
  print: "M5 7V2h11v5M5 16H2V8h17v8h-3 M5 13h11v7H5z",
};
export function Icon({ name, size = 16 }: { name: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 22 22"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}
