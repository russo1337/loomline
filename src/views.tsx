import { useMenu, type TaskActions } from "./contextMenu";
import { useRef, useState } from "react";
import { day, iso, ordered, uid, type Project } from "./model";
import { workload, type Schedule } from "./schedule";
import { Field, type Edit } from "./editor";
import { Icon } from "./icons";
import { fmt } from "./timeline";
import { download } from "./io";
import { exportChart } from "./chartExport";
export const money = (n: number, p: Project) =>
  new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: p.currency,
    maximumFractionDigits: 2,
  }).format(n);
export function People({
  taskActions,
  p,
  s,
  edit,
  jump,
}: {
  taskActions: TaskActions;
  p: Project;
  s: Schedule;
  edit: Edit;
  jump: (id: string) => void;
}) {
  const menu = useMenu();
  const [open, setOpen] = useState<string | null>(null);
  const addPerson = () => {
    const id = uid();
    edit((q) => {
      q.resources.push({
        id,
        name: "New person",
        role: "",
        hourlyRate: 0,
        capacity: 100,
      });
    });
    setOpen(id);
  };
  return (
    <div
      className="viewbody"
      tabIndex={0}
      {...menu("Workload", () => [{ label: "Add person", run: addPerson }])}
    >
      <div className="spread">
        <h2>Team capacity</h2>
        <button onClick={addPerson}>
          <Icon name="plus" /> Add person
        </button>
      </div>
      {p.resources.map((r, i) => {
        const load = workload(p, s, r.id);
        const peak = load.reduce((a, [, v]) => Math.max(a, v.percent), 0),
          over = load.filter(([, v]) => v.percent > r.capacity);
        return (
          <section
            className="person"
            key={r.id}
            {...menu(r.name, () => [
              {
                label: "Edit person",
                run: () => {
                  setOpen(r.id);
                  requestAnimationFrame(() =>
                    document
                      .querySelector<HTMLInputElement>(".person-content input")
                      ?.focus(),
                  );
                },
              },
              {
                label: open === r.id ? "Hide assignments" : "Show assignments",
                run: () => setOpen(open === r.id ? null : r.id),
              },
              { label: "Add person", run: addPerson },
              null,
              {
                label: "Remove person…",
                danger: true,
                run: () => {
                  if (
                    !confirm(
                      "Remove " + r.name + " and their task assignments?",
                    )
                  )
                    return;
                  edit((q) => {
                    q.resources = q.resources.filter((x) => x.id !== r.id);
                    for (const t of q.tasks)
                      t.assignments = t.assignments.filter(
                        (a) => a.resource !== r.id,
                      );
                  });
                },
              },
            ])}
          >
            <button
              className="person-head"
              onClick={() => setOpen(open === r.id ? null : r.id)}
              aria-expanded={open === r.id}
            >
              <span className={"avatar color" + (i % 3)}>
                {r.name
                  .split(" ")
                  .map((n) => n[0])
                  .slice(0, 2)
                  .join("")}
              </span>
              <span>
                <b>{r.name}</b>
                <small>{r.role || "Team member"}</small>
              </span>
              <span className={"pill " + (over.length ? "warn" : "")}>
                {over.length
                  ? over.length + " overloaded days"
                  : peak
                    ? "Within capacity"
                    : "Available"}
              </span>
              <Icon name="down" />
            </button>
            {open === r.id && (
              <div className="person-content">
                <div className="fields">
                  {(["name", "role", "capacity", "hourlyRate"] as const).map(
                    (key, i) => (
                      <Field
                        key={key}
                        label={
                          ["Name", "Role", "Capacity (%)", "Hourly rate"][i]
                        }
                        value={r[key]}
                        type={i < 2 ? "text" : "number"}
                        min={0}
                        change={(v) =>
                          edit((q) => {
                            Object.assign(
                              q.resources.find((x) => x.id === r.id)!,
                              { [key]: i < 2 ? v : Number(v) },
                            );
                          })
                        }
                      />
                    ),
                  )}
                </div>
                <h3>Assignments</h3>
                {p.tasks
                  .filter((t) => t.assignments.some((a) => a.resource === r.id))
                  .map((t) => (
                    <button
                      className="assignment"
                      {...menu(t.name, () => [
                        { label: "Show in schedule", run: () => jump(t.id) },
                        {
                          label: "Unassign " + r.name,
                          run: () =>
                            edit((q) => {
                              const task = q.tasks.find((x) => x.id === t.id)!;
                              task.assignments = task.assignments.filter(
                                (a) => a.resource !== r.id,
                              );
                            }),
                        },
                        null,
                        ...taskActions(t.id),
                      ])}
                      key={t.id}
                      onClick={() => jump(t.id)}
                    >
                      {t.name}
                      <span>
                        {fmt(s[t.id].start)} – {fmt(s[t.id].finish)}
                      </span>
                    </button>
                  ))}
                {over.length > 0 && (
                  <>
                    <h3>Over capacity</h3>
                    {over.map(([d, v]) => (
                      <div className="overload" key={d}>
                        <b>
                          {fmt(iso(d))} · {v.percent}%
                        </b>
                        {v.ids.map((id) => (
                          <button
                            key={id}
                            {...menu("Assignment", () => taskActions(id))}
                            onClick={() => jump(id)}
                          >
                            {p.tasks.find((t) => t.id === id)!.name}
                          </button>
                        ))}
                      </div>
                    ))}
                  </>
                )}
              </div>
            )}
          </section>
        );
      })}
      {!p.resources.length && (
        <p>Add a person to track assignments and daily capacity.</p>
      )}
    </div>
  );
}
export function Network({
  taskActions,
  edit,
  p,
  s,
  jump,
}: {
  taskActions: TaskActions;
  edit: Edit;
  p: Project;
  s: Schedule;
  jump: (id: string) => void;
}) {
  const menu = useMenu();
  const parents = new Set(p.tasks.map((t) => t.parent)),
    tasks = ordered(p).filter((t) => !parents.has(t.id)),
    level = new Map<string, number>(),
    count = new Map<number, number>(),
    pos = new Map<string, { x: number; y: number }>();
  const following = new Map<string, string[]>(),
    remaining = new Map(tasks.map((t) => [t.id, t.links.length]));
  for (const t of tasks)
    for (const l of t.links) {
      if (!following.has(l.from)) following.set(l.from, []);
      following.get(l.from)!.push(t.id);
    }
  const ready = tasks.filter((t) => !t.links.length).map((t) => t.id);
  for (let i = 0; i < ready.length; i++) {
    const id = ready[i],
      col = level.get(id) ?? 0;
    level.set(id, col);
    for (const target of following.get(id) ?? []) {
      level.set(target, Math.max(level.get(target) ?? 0, col + 1));
      const left = remaining.get(target)! - 1;
      remaining.set(target, left);
      if (!left) ready.push(target);
    }
  }
  for (const t of tasks) {
    const col = level.get(t.id)!,
      row = count.get(col) ?? 0;
    count.set(col, row + 1);
    pos.set(t.id, { x: 24 + col * 218, y: 24 + row * 110 });
  }
  const viewport = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const width = Math.max(280, ...Array.from(pos.values(), (v) => v.x + 215));
  const height = Math.max(160, ...Array.from(pos.values(), (v) => v.y + 112));
  const fit = () => {
    const el = viewport.current;
    if (el)
      setZoom(Math.min(1, el.clientWidth / width, el.clientHeight / height));
  };
  return (
    <section className="network-view">
      <div className="network-legend">
        <span>Complete</span>
        <span>In progress</span>
        <span>Planned</span>
        <div className="actions">
          <button onClick={() => setZoom(1)} title="Reset network zoom">
            {Math.round(zoom * 100)}%
          </button>
          <button onClick={fit}>Fit flow</button>
        </div>
      </div>
      <div className="network" ref={viewport}>
        <div
          style={{
            position: "relative",
            width,
            height,
            zoom,
          }}
        >
          <svg width="100%" height="100%" style={{ position: "absolute" }}>
            <defs>
              <marker
                id="arrow"
                viewBox="0 0 10 10"
                refX="9"
                refY="5"
                markerWidth="6"
                markerHeight="6"
                orient="auto"
              >
                <path d="M0 0L10 5 0 10" fill="var(--wire)" />
              </marker>
            </defs>
            {tasks.flatMap((t) => {
              const counts = new Map<string, number>(),
                seen = new Map<string, number>();
              for (const link of t.links)
                counts.set(link.from, (counts.get(link.from) ?? 0) + 1);
              return t.links.map((l, i) => {
                const a = pos.get(l.from)!,
                  b = pos.get(t.id)!;
                const ordinal = seen.get(l.from) ?? 0,
                  count = counts.get(l.from)!;
                seen.set(l.from, ordinal + 1);
                const offset =
                  (ordinal - (count - 1) / 2) * Math.min(16, 40 / count);
                const d = `M${a.x + 178} ${a.y + 33 + offset} H${a.x + 195} V${b.y + 33 + offset} H${b.x}`;
                const label =
                  (p.tasks.find((x) => x.id === l.from)?.name ??
                    "Predecessor") +
                  " → " +
                  t.name +
                  " (" +
                  l.type +
                  ", lag " +
                  l.lag +
                  ")";
                return (
                  <g
                    key={t.id + i}
                    tabIndex={0}
                    aria-label={label}
                    {...menu(label, () => [
                      { label: "Show predecessor", run: () => jump(l.from) },
                      { label: "Show successor", run: () => jump(t.id) },
                      null,
                      {
                        label: "Remove dependency",
                        run: () =>
                          edit((q) => {
                            const task = q.tasks.find((x) => x.id === t.id)!;
                            task.links.splice(i, 1);
                          }),
                      },
                    ])}
                  >
                    <path
                      d={d}
                      fill="none"
                      stroke="transparent"
                      strokeWidth="12"
                    />
                    <path
                      d={d}
                      fill="none"
                      stroke="var(--wire)"
                      markerEnd="url(#arrow)"
                    />
                  </g>
                );
              });
            })}
          </svg>
          {tasks.map((t, index) => {
            const { x, y } = pos.get(t.id)!;
            return (
              <button
                className={
                  "node " +
                  (t.progress === 100
                    ? "done"
                    : t.progress
                      ? "active"
                      : "planned")
                }
                {...menu(t.name, () => taskActions(t.id))}
                style={{ left: x, top: y }}
                key={t.id}
                onClick={() => jump(t.id)}
              >
                <span className="node-state">
                  Step {String(index + 1).padStart(2, "0")} ·{" "}
                  {t.progress === 100
                    ? "Done"
                    : t.progress
                      ? "In progress"
                      : "Planned"}
                </span>
                <b>{t.name}</b>
                <small>
                  {fmt(s[t.id].start)} ·{" "}
                  {t.days ? t.days + " working days" : "Milestone"}
                </small>
              </button>
            );
          })}
          {!tasks.length && (
            <p className="empty">Add tasks to see their relationships.</p>
          )}
        </div>
      </div>
    </section>
  );
}
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
export function Reports({
  taskActions,
  p,
  s,
  print,
  onError,
}: {
  taskActions: TaskActions;
  p: Project;
  s: Schedule;
  print: () => void;
  onError: (s: string) => void;
}) {
  const menu = useMenu();
  const tasks = ordered(p),
    headers = [
      "Task",
      "Start",
      "Finish",
      "Complete",
      "Cost (" + p.currency + ")",
    ];
  const rows = tasks.map((t) => [
    t.name,
    s[t.id].start,
    s[t.id].finish,
    s[t.id].progress + "%",
    s[t.id].cost.toFixed(2),
  ]);
  const groups = new Set(tasks.map((t) => t.parent));
  const depths = new Map<string, number>();
  for (const t of tasks)
    depths.set(t.id, t.parent ? (depths.get(t.parent) ?? 0) + 1 : 0);
  const csv = () =>
    download(
      [headers, ...rows]
        .map((r) =>
          r
            .map(
              (v) =>
                '"' +
                (/^[=+@\-\t\r]/.test(v) ? "'" : "") +
                v.replaceAll('"', '""') +
                '"',
            )
            .join(","),
        )
        .join("\r\n"),
      p.name + ".csv",
      "text/csv",
    );
  const html = () =>
    download(
      '<!doctype html><meta charset="utf-8"><title>' +
        esc(p.name) +
        "</title><h1>" +
        esc(p.name) +
        "</h1><table>" +
        [headers, ...rows]
          .map(
            (r, i) =>
              "<tr>" +
              r
                .map((v) =>
                  i ? "<td>" + esc(v) + "</td>" : "<th>" + esc(v) + "</th>",
                )
                .join("") +
              "</tr>",
          )
          .join("") +
        "</table>",
      p.name + ".html",
      "text/html",
    );
  const ical = () => {
    const escapeText = (v: string) =>
      v
        .replaceAll("\\", "\\\\")
        .replaceAll("\n", "\\n")
        .replaceAll(";", "\\;")
        .replaceAll(",", "\\,");
    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, "")
      .replace(/\.\d{3}/, "");
    download(
      [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Loomline//Planner//EN",
        ...tasks.flatMap((t) => [
          "BEGIN:VEVENT",
          "UID:" + escapeText(t.id) + "@loomline",
          "DTSTAMP:" + stamp,
          "DTSTART;VALUE=DATE:" + s[t.id].start.replaceAll("-", ""),
          "DTEND;VALUE=DATE:" +
            iso(day(s[t.id].finish) + 1).replaceAll("-", ""),
          "SUMMARY:" + escapeText(t.name),
          "END:VEVENT",
        ]),
        "END:VCALENDAR",
        "",
      ].join("\r\n"),
      p.name + ".ics",
      "text/calendar",
    );
  };
  const png = () => void exportChart(p, s).catch((e) => onError(e.message));
  const reportActions = () => [
    { label: "Export chart PNG", run: png },
    { label: "Export CSV", run: csv },
    { label: "Export HTML", run: html },
    { label: "Export calendar", run: ical },
    { label: "Print / PDF…", run: print },
  ];
  return (
    <div
      className="viewbody report"
      tabIndex={0}
      {...menu("Report", reportActions)}
    >
      <div className="spread">
        <h2>
          <Icon name="report" /> Project report
        </h2>
        <div className="actions">
          <button onClick={png}>Chart PNG</button>
          <button onClick={csv}>CSV</button>
          <button onClick={html}>HTML</button>
          <button onClick={ical}>Calendar</button>
          <button onClick={print}>
            <Icon name="print" /> Print / PDF
          </button>
        </div>
      </div>
      <table>
        <thead>
          <tr>
            {headers.map((x) => (
              <th key={x}>{x}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr
              key={tasks[i].id}
              tabIndex={0}
              {...menu(tasks[i].name, () => [
                ...taskActions(tasks[i].id),
                null,
                ...reportActions(),
              ])}
            >
              {r.map((v, j) => (
                <td key={j}>
                  {j === 0 ? (
                    <span
                      className="report-name"
                      style={{
                        paddingLeft: (depths.get(tasks[i].id) ?? 0) * 14,
                      }}
                    >
                      <Icon
                        name={
                          groups.has(tasks[i].id)
                            ? "open"
                            : tasks[i].days
                              ? "list"
                              : "flag"
                        }
                        size={13}
                      />{" "}
                      {v}
                    </span>
                  ) : j === 3 ? (
                    <span className="report-progress">
                      <progress value={s[tasks[i].id].progress} max={100} />
                      {v}
                    </span>
                  ) : (
                    v
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Settings({ p, edit }: { p: Project; edit: Edit }) {
  return (
    <div className="viewbody settings">
      <h2>
        <Icon name="settings" /> Project settings
      </h2>
      <div className="settings-grid">
        <Field
          label="Project name"
          value={p.name}
          change={(v) =>
            edit((q) => {
              q.name = v.trim() || "Untitled project";
            })
          }
        />
        <Field
          label="Currency (three-letter code)"
          value={p.currency}
          change={(v) =>
            edit((q) => {
              q.currency = v.toUpperCase();
            })
          }
        />
      </div>
      <section className="calendar-panel">
        <h3>Working calendar</h3>
        <div className="daypicker">
          {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d, i) => (
            <button
              key={d}
              aria-pressed={p.calendar.weekdays.includes(i)}
              onClick={() =>
                edit((q) => {
                  const a = q.calendar.weekdays;
                  q.calendar.weekdays = a.includes(i)
                    ? a.filter((x) => x !== i)
                    : [...a, i];
                })
              }
            >
              {d}
            </button>
          ))}
        </div>
      </section>
      <div className="settings-grid">
        <Field
          label="Hours per working day"
          type="number"
          value={p.calendar.hours}
          min={0.01}
          max={24}
          change={(v) =>
            edit((q) => {
              q.calendar.hours = Number(v);
            })
          }
        />
        <label className="field">
          Non-working dates
          <input
            type="date"
            onChange={(e) => {
              const v = e.target.value;
              if (v && !p.calendar.holidays.includes(v))
                edit((q) => {
                  q.calendar.holidays.push(v);
                });
              e.target.value = "";
            }}
          />
        </label>
      </div>
      {p.calendar.holidays.map((d) => (
        <button
          key={d}
          onClick={() =>
            edit((q) => {
              q.calendar.holidays = q.calendar.holidays.filter((x) => x !== d);
            })
          }
        >
          {d} ×
        </button>
      ))}
    </div>
  );
}
