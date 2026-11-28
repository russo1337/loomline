import { useMenu, type TaskActions } from "./contextMenu";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { day, iso, ordered, today, type Project, type Task } from "./model";
import type { Schedule } from "./schedule";
import { Icon } from "./icons";
export const fmt = (
  date: string,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
) =>
  new Intl.DateTimeFormat(undefined, { ...options, timeZone: "UTC" }).format(
    new Date(date + "T00:00:00Z"),
  );
const ROW = 43,
  COL = 300;
type Props = {
  taskActions: TaskActions;
  p: Project;
  s: Schedule;
  selected: string | null;
  select: (id: string) => void;
  inspect: () => void;
  collapsed: Set<string>;
  toggle: (id: string) => void;
  query: string;
  zoom: number;
  base: string;
  rename: (id: string, v: string) => void;
  add: (under?: string) => void;
  indent: (id: string, out: boolean) => void;
  drag: (id: string, start: string, commit: boolean) => void;
  cancel: () => void;
  focusId: string | null;
  consumeFocus: () => void;
  origin: number;
  critical: boolean;
  reveal: string | null;
};
export function Timeline({
  taskActions,
  p,
  s,
  selected,
  select,
  inspect,
  collapsed,
  toggle,
  query,
  zoom,
  base,
  rename,
  add,
  indent,
  drag,
  cancel,
  focusId,
  consumeFocus,
  origin,
  critical,
  reveal,
}: Props) {
  const menu = useMenu();
  const el = useRef<HTMLDivElement>(null),
    [scroll, setScroll] = useState({
      top: 0,
      left: 0,
      height: 650,
      width: 1050,
    }),
    [editing, setEditing] = useState<string | null>(null);
  const pointer = useRef<{
    id: string;
    x: number;
    start: number;
    delta: number;
  } | null>(null);
  const all = useMemo(() => ordered(p), [p]),
    parents = useMemo(() => new Set(p.tasks.map((t) => t.parent)), [p]);
  const rows = useMemo(() => {
    const hidden = new Set<string>(),
      depth = new Map<string, number>();
    return all.flatMap((t) => {
      const level = t.parent ? (depth.get(t.parent) ?? 0) + 1 : 0;
      depth.set(t.id, level);
      if (
        !query &&
        t.parent &&
        (hidden.has(t.parent) || collapsed.has(t.parent))
      ) {
        hidden.add(t.id);
        return [];
      }
      return t.name.toLowerCase().includes(query.toLowerCase())
        ? [{ t, level }]
        : [];
    });
  }, [all, collapsed, query]);
  useLayoutEffect(() => {
    const node = el.current!;
    const update = () =>
      setScroll({
        top: node.scrollTop,
        left: node.scrollLeft,
        height: node.clientHeight,
        width: node.clientWidth,
      });
    const ro = new ResizeObserver(update);
    ro.observe(node);
    node.addEventListener("scroll", update);
    update();
    return () => {
      ro.disconnect();
      node.removeEventListener("scroll", update);
    };
  }, []);
  useEffect(() => {
    if (focusId) {
      const i = rows.findIndex((r) => r.t.id === focusId);
      if (i >= 0) {
        el.current!.scrollTop = Math.max(0, i * ROW - ROW * 2);
        setEditing(focusId);
        consumeFocus();
      }
    }
  }, [focusId, rows, consumeFocus]);
  useEffect(() => {
    if (!reveal || !el.current) return;
    const i = rows.findIndex((r) => r.t.id === reveal);
    if (i < 0) return;
    const node = el.current,
      rowTop = i * ROW;
    if (
      rowTop < node.scrollTop ||
      rowTop + ROW > node.scrollTop + node.clientHeight - 47
    )
      node.scrollTop = Math.max(0, rowTop - ROW * 2);
    const bar = (day(s[reveal].start) - origin) * zoom;
    if (
      bar < node.scrollLeft ||
      bar > node.scrollLeft + node.clientWidth - COL - 30
    )
      node.scrollLeft = Math.max(0, bar - zoom);
  }, [reveal, rows, s, origin, zoom]);
  const points = Object.values(s),
    end =
      points.reduce((max, r) => Math.max(max, day(r.finish)), origin + 35) + 9;
  const width = Math.max(scroll.width - COL, (end - origin) * zoom, 300),
    first = Math.max(0, Math.floor(scroll.top / ROW) - 4),
    last = Math.min(rows.length, first + Math.ceil(scroll.height / ROW) + 9);
  const left = Math.max(0, Math.floor(scroll.left / zoom) - 1),
    right = Math.min(
      Math.ceil(width / zoom),
      left + Math.ceil(scroll.width / zoom) + 4,
    );
  const ticks = Array.from(
      { length: Math.max(0, right - left) },
      (_, i) => i + left,
    ),
    index = new Map(rows.map(({ t }, i) => [t.id, i])),
    baseline = p.baselines.find((b) => b.id === base);
  const x = (date: string) => (day(date) - origin) * zoom;
  const selectedTask = (t: Task) => {
    select(t.id);
    inspect();
  };
  const showInput = (id: string) => {
    select(id);
    setEditing(id);
  };
  return (
    <div ref={el} className="timeline-scroll" aria-label="Project schedule">
      <div
        style={{ width: COL + width, minHeight: "100%", position: "relative" }}
      >
        <div className="timeline-head">
          <div className="outline-head" style={{ width: COL }}>
            <span>Task name</span>
            <span>Days</span>
          </div>
          <div className="dates" style={{ width }}>
            {ticks.map((i) => {
              const d = iso(origin + i),
                date = new Date(d + "T00:00:00Z");
              return (
                <div
                  key={i}
                  className={
                    "tick " +
                    ([0, 6].includes(date.getUTCDay()) ? "weekend" : "")
                  }
                  style={{ left: i * zoom, width: zoom }}
                >
                  {(i === left || date.getUTCDate() === 1) && (
                    <strong>
                      {fmt(d, { month: "short", year: "numeric" })}
                    </strong>
                  )}
                  <span>{date.getUTCDate()}</span>
                </div>
              );
            })}
          </div>
        </div>
        <div
          role="treegrid"
          aria-label="Tasks"
          aria-rowcount={rows.length}
          style={{ height: rows.length * ROW, position: "relative" }}
        >
          <svg
            aria-hidden="true"
            style={{ position: "absolute", left: COL, top: 0 }}
            width={width}
            height={rows.length * ROW}
          >
            {ticks.map((i) => (
              <rect
                key={i}
                x={i * zoom}
                width={zoom}
                height="100%"
                fill={
                  [0, 6].includes(new Date((origin + i) * 86400000).getUTCDay())
                    ? "var(--panel)"
                    : "transparent"
                }
                stroke="var(--border)"
                strokeWidth=".6"
              />
            ))}
            {ticks.includes(day(today()) - origin) && (
              <line
                x1={x(today()) + zoom / 2}
                x2={x(today()) + zoom / 2}
                y2="100%"
                stroke="var(--cyan)"
                strokeDasharray="3 4"
              />
            )}
            {rows.slice(first, last).flatMap(({ t }, k) =>
              t.links.map((l, n) => {
                const j = index.get(l.from);
                if (j === undefined) return null;
                const a = s[l.from],
                  b = s[t.id],
                  x1 =
                    l.type[0] === "F" ? x(a.finish) + zoom - 3 : x(a.start) + 3,
                  x2 =
                    l.type[1] === "F" ? x(b.finish) + zoom - 3 : x(b.start) + 3,
                  y1 = j * ROW + ROW / 2,
                  y2 = (first + k) * ROW + ROW / 2;
                return (
                  <path
                    key={t.id + n}
                    d={`M${x1} ${y1} h5 V${(y1 + y2) / 2} H${x2 - 6} V${y2} H${x2}`}
                    fill="none"
                    stroke="var(--wire)"
                    strokeWidth="1.4"
                  />
                );
              }),
            )}
          </svg>
          {rows.slice(first, last).map(({ t, level }, k) => {
            const i = first + k,
              r = s[t.id],
              group = parents.has(t.id),
              barX = x(r.start) + 3,
              barW = Math.max(8, x(r.finish) - x(r.start) + zoom - 6),
              b = baseline?.spans[t.id];
            return (
              <div
                {...menu(t.name, () => {
                  select(t.id);
                  return taskActions(t.id);
                })}
                role="row"
                aria-level={level + 1}
                aria-selected={selected === t.id}
                aria-rowindex={i + 1}
                key={t.id}
                className={
                  "taskrow " +
                  (selected === t.id ? "selected " : "") +
                  (group ? "group" : "")
                }
                style={{ top: i * ROW, height: ROW }}
                onClick={() => select(t.id)}
              >
                <div
                  className="outline-cell"
                  role="gridcell"
                  style={{
                    width: COL,
                    paddingLeft: 12 + Math.min(level, 8) * 13,
                  }}
                >
                  {group ? (
                    <button
                      className="twisty"
                      aria-label={
                        (collapsed.has(t.id) ? "Expand " : "Collapse ") + t.name
                      }
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(t.id);
                      }}
                    >
                      <Icon
                        name={collapsed.has(t.id) ? "right" : "down"}
                        size={12}
                      />
                    </button>
                  ) : (
                    <span
                      className={"dot " + (r.progress === 100 ? "done" : "")}
                    />
                  )}
                  {editing === t.id ? (
                    <input
                      className="inline-name"
                      aria-label="Task name"
                      autoFocus
                      defaultValue={t.name}
                      onFocus={(e) => e.target.select()}
                      onBlur={(e) => {
                        if (e.target.value.trim() && e.target.value !== t.name)
                          rename(t.id, e.target.value.trim());
                        setEditing(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          e.currentTarget.value = t.name;
                          e.currentTarget.blur();
                        }
                        if (e.key === "Enter") {
                          e.currentTarget.blur();
                          requestAnimationFrame(() =>
                            el.current
                              ?.querySelector<HTMLButtonElement>(
                                '[aria-rowindex="' + (i + 1) + '"] .taskname',
                              )
                              ?.focus(),
                          );
                        }
                      }}
                    />
                  ) : (
                    <button
                      className="taskname"
                      title={t.name}
                      onClick={() => select(t.id)}
                      onDoubleClick={() => showInput(t.id)}
                      onKeyDown={(e) => {
                        if (e.key === "F2") {
                          e.preventDefault();
                          showInput(t.id);
                        }
                        if (e.key === "Enter") {
                          e.preventDefault();
                          add(t.id);
                        }
                        if (
                          e.altKey &&
                          (e.key === "ArrowLeft" || e.key === "ArrowRight")
                        ) {
                          e.preventDefault();
                          indent(t.id, e.key === "ArrowLeft");
                        }
                        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                          e.preventDefault();
                          const n = i + (e.key === "ArrowDown" ? 1 : -1);
                          if (n >= 0 && n < rows.length) {
                            select(rows[n].t.id);
                            el.current!.scrollTop = Math.max(
                              0,
                              n * ROW - scroll.height / 2,
                            );
                            requestAnimationFrame(() =>
                              el.current
                                ?.querySelector<HTMLButtonElement>(
                                  '[aria-rowindex="' + (n + 1) + '"] .taskname',
                                )
                                ?.focus(),
                            );
                          }
                        }
                      }}
                    >
                      {t.name}
                    </button>
                  )}
                  <span className="days">
                    {group ? "—" : t.days === 0 ? "◆" : t.days + "d"}
                  </span>
                </div>
                <div
                  role="gridcell"
                  className="barcell"
                  style={{ left: COL + barX, width: barW }}
                >
                  <button
                    aria-label={t.name + ", " + r.start + " to " + r.finish}
                    title={
                      t.name +
                      " · " +
                      r.start +
                      " → " +
                      r.finish +
                      " · " +
                      r.progress +
                      "%"
                    }
                    className={
                      "bar " +
                      (critical && r.critical ? "critical " : "") +
                      (group
                        ? "summary"
                        : !t.days
                          ? "milestone"
                          : r.progress === 100
                            ? "complete"
                            : r.progress > 0
                              ? "started"
                              : "planned")
                    }
                    onDoubleClick={() => selectedTask(t)}
                    onPointerDown={(e) => {
                      if (
                        group ||
                        e.button !== 0 ||
                        (e.ctrlKey && /Mac/.test(navigator.platform))
                      )
                        return;
                      select(t.id);
                      pointer.current = {
                        id: t.id,
                        x: e.clientX,
                        start: day(r.start),
                        delta: 0,
                      };
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={(e) => {
                      const v = pointer.current;
                      if (!v || v.id !== t.id) return;
                      const delta = Math.round((e.clientX - v.x) / zoom);
                      if (delta !== v.delta) {
                        v.delta = delta;
                        drag(t.id, iso(v.start + delta), false);
                      }
                    }}
                    onPointerCancel={() => {
                      pointer.current = null;
                      cancel();
                    }}
                    onPointerUp={() => {
                      const v = pointer.current;
                      pointer.current = null;
                      if (v?.delta) drag(t.id, iso(v.start + v.delta), true);
                      else cancel();
                    }}
                  >
                    {!group && t.days > 0 && (
                      <>
                        <i style={{ width: r.progress + "%" }} />
                        <span>
                          {r.progress ? r.progress + "%" : t.days + "d"}
                        </span>
                      </>
                    )}
                  </button>
                </div>
                {b && (
                  <div
                    className="baseline-bar"
                    title={baseline?.name}
                    style={{
                      left: COL + x(b.start) + 3,
                      width: Math.max(4, x(b.finish) - x(b.start) + zoom - 6),
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
        {!rows.length && (
          <div className="empty">
            {p.tasks.length
              ? "No matching tasks."
              : "Add your first task to start planning."}
          </div>
        )}
      </div>
    </div>
  );
}
