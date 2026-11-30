import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  day,
  descendants,
  emptyProject,
  example,
  makeTask,
  groupForChildren,
  today,
  uid,
  type Project,
} from "./model";
import { schedule, type Schedule } from "./schedule";
import { desktop, browse, download, draft, serialize } from "./io";
import { Inspector, type Edit } from "./editor";
import { Timeline, fmt, type BarEdit } from "./timeline";
import { Network, People, Reports, Settings, money } from "./views";
import { Icon } from "./icons";
import { Projects } from "./projects";
import {
  listRecent,
  rememberProject,
  readRecent,
  forgetRecent,
} from "./library";
import type { Recent } from "./io";
import { MenuProvider, useMenu, type TaskActions } from "./contextMenu";
import mark from "../assets/mark.svg";
import "./style.css";

const worker = new Worker(new URL("./worker.ts", import.meta.url), {
  type: "module",
});
let serial = 0;
const pending = new Map<
  number,
  { ok: (s: Schedule) => void; fail: (e: Error) => void }
>();
worker.onmessage = ({ data }) => {
  const cb = pending.get(data.id);
  pending.delete(data.id);
  if (data.error) cb?.fail(Error(data.error));
  else cb?.ok(data.result);
};
worker.onerror = (e) => {
  for (const cb of pending.values()) cb.fail(Error(e.message));
  pending.clear();
};
const compute = (project: Project) =>
  new Promise<Schedule>((ok, fail) => {
    const id = ++serial;
    pending.set(id, { ok, fail });
    worker.postMessage({ id, project });
  });
type State = { p: Project; s: Schedule };
type View = "Schedule" | "Workload" | "Dependencies" | "Reports" | "Settings";
const views: Record<View, string> = {
  Schedule: "schedule",
  Workload: "people",
  Dependencies: "network",
  Reports: "report",
  Settings: "settings",
};
function App() {
  const menu = useMenu();
  const [inspectorTab, setInspectorTab] = useState("Details");
  const [state, setState] = useState<State>(() => {
      const p = example();
      return { p, s: schedule(p) };
    }),
    { p, s } = state,
    live = useRef(state);
  const browserFilename = useRef<string | null>(null);
  const [library, setLibrary] = useState(true),
    [recents, setRecents] = useState<Recent[]>([]),
    [sample, setSample] = useState(true);
  const refresh = async () => setRecents(await listRecent());
  const remember = async (q: Project, name: string, text: string) => {
    try {
      await rememberProject(q, name, text);
      await refresh();
    } catch {
      setError(
        "The project is open, but its recent entry could not be recorded.",
      );
    }
  };
  const [view, setView] = useState<View>("Schedule"),
    [selected, select] = useState<string | null>(null),
    [inspecting, setInspecting] = useState(false),
    [collapsed, setCollapsed] = useState(new Set<string>()),
    [query, setQuery] = useState(""),
    [zoom, setZoom] = useState(28),
    [critical, setCritical] = useState(false),
    [reveal, setReveal] = useState<string | null>(null),
    [base, setBase] = useState(""),
    [focus, setFocus] = useState<string | null>(null);
  const [modified, setModified] = useState(false),
    saved = useRef<Project | null>(p),
    [error, setError] = useState(""),
    [message, setMessage] = useState(""),
    [preview, setPreview] = useState<Schedule | null>(null),
    previewId = useRef(0);
  const undo = useRef<State[]>([]),
    redo = useRef<State[]>([]),
    queue = useRef(Promise.resolve());
  const commands = useRef<(s: string) => void>(() => {});
  const run = (fn: () => Promise<void>) => {
    queue.current = queue.current.then(fn).catch((e) => {
      setError(e.message || String(e));
    });
    return queue.current;
  };
  const update = (v: State) => {
    live.current = v;
    setState(v);
    setPreview(null);
    previewId.current++;
    setMessage("");
  };
  const persist = async (v: State) => {
    const dirty = v.p !== saved.current;
    setModified(dirty);
    await draft(dirty ? serialize(v.p) : null, browserFilename.current);
  };
  const edit: Edit = (fn) => {
    void run(async () => {
      const old = live.current,
        q = structuredClone(old.p);
      if (fn(q) === false) return;
      const v = { p: q, s: await compute(q) };
      undo.current = [...undo.current.slice(-99), old];
      redo.current = [];
      update(v);
      await persist(v);
    });
  };
  const reset = (v: State, dirty: boolean) => {
    setLibrary(false);
    setSample(false);
    undo.current = [];
    redo.current = [];
    saved.current = dirty ? null : v.p;
    update(v);
    setModified(dirty);
    select(null);
    setInspecting(false);
    setCollapsed(new Set());
    setQuery("");
    setBase("");
    setView("Schedule");
  };
  const safeReplace = () =>
    live.current.p === saved.current ||
    window.confirm("Discard unsaved edits to this project?");
  const open = async (external: boolean, recentKey?: string) => {
    const f = recentKey
      ? await readRecent(recentKey)
      : external
        ? await desktop?.read(true)
        : await browse();
    if (!f) return;
    const q = JSON.parse(f.text) as Project;
    const v = { p: q, s: await compute(q) };
    if (!safeReplace()) return;
    await desktop?.adopt(true);
    if (!desktop) await draft(null);
    browserFilename.current = f.name;
    reset(v, false);
    setMessage("Opened " + f.name);
    await remember(q, f.name, f.text);
  };
  const act = (name: string) => {
    if (
      [
        "projects",
        "save",
        "saveAs",
        "close",
        "open",
        "external",
        "new",
        "print",
      ].includes(name) &&
      document.activeElement instanceof HTMLElement
    )
      document.activeElement.blur();
    void run(async () => {
      if (name === "projects") {
        setLibrary(true);
        await refresh();
        return;
      }
      if (name === "close") {
        if (live.current.p !== saved.current) await persist(live.current);
        await desktop?.close();
        return;
      }
      if (name === "save" || name === "saveAs") {
        const v = live.current,
          text = serialize(v.p);
        let filename = browserFilename.current ?? v.p.name + ".loomline";
        if (desktop) {
          if (!(await desktop.save(text, name === "saveAs", v.p.name))) return;
        } else {
          if (name === "saveAs") {
            const choice = window.prompt("Save project as", filename)?.trim();
            if (!choice) return;
            filename = choice.endsWith(".loomline")
              ? choice
              : choice + ".loomline";
          }
          download(text, filename, "application/json");
          browserFilename.current = filename;
        }
        saved.current = v.p;
        await persist(v);
        setMessage("Project saved");
        setSample(false);
        await remember(v.p, filename, text);
        return;
      }
      if (name === "open" || name === "external")
        return open(name === "external");
      if (name === "new") {
        if (!safeReplace()) return;
        const q = emptyProject();
        await desktop?.adopt(false);
        if (!desktop) await draft(null);
        browserFilename.current = null;
        reset({ p: q, s: {} }, false);
        setView("Settings");
        return;
      }
      if (name === "undo" || name === "redo") {
        const from = name === "undo" ? undo : redo,
          to = name === "undo" ? redo : undo;
        const v = from.current.pop();
        if (v) {
          to.current.push(live.current);
          update(v);
          await persist(v);
        }
        return;
      }
      if (name === "print") {
        setLibrary(false);
        setView("Reports");
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        if (desktop) desktop.print();
        else window.print();
      }
    });
  };
  commands.current = act;
  useEffect(() => {
    const off = desktop?.onAction((n) => commands.current(n));
    void run(async () => {
      const text = desktop
        ? await desktop.recover()
        : localStorage.getItem("loomline.recovery");
      if (text) {
        const recovered = JSON.parse(text);
        const wrapped = !desktop && recovered?.kind === "browser-draft";
        const q = wrapped ? recovered.project : recovered;
        if (wrapped) browserFilename.current = recovered.filename;
        const v = { p: q, s: await compute(q) };
        if (desktop) await desktop.resume();
        reset(v, true);
        setMessage("Recovered unsaved project");
      }
      if (desktop) {
        await desktop.ready();
        await open(true);
      }
      await refresh();
    });
    return off;
  }, []);
  useEffect(() => {
    if (!message) return;
    const timeout = setTimeout(() => setMessage(""), 4200);
    return () => clearTimeout(timeout);
  }, [message]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (desktop || !(e.metaKey || e.ctrlKey)) return;
      const k = e.key.toLowerCase();
      if (["s", "o", "z"].includes(k)) {
        e.preventDefault();
        act(
          k === "z"
            ? e.shiftKey
              ? "redo"
              : "undo"
            : k === "s"
              ? "save"
              : "open",
        );
      }
    };
    const before = (e: BeforeUnloadEvent) => {
      if (!desktop && modified) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("keydown", key);
    window.addEventListener("beforeunload", before);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("beforeunload", before);
    };
  }, [modified]);
  const add = (anchor = selected, child = false) => {
    const t = makeTask(
      "New task",
      anchor && s[anchor] ? s[anchor].start : today(),
    );
    const sibling = p.tasks.find((t) => t.id === anchor);
    edit((q) => {
      t.parent =
        child && anchor
          ? groupForChildren(q, anchor)
          : (sibling?.parent ?? null);
      const i = q.tasks.findIndex((x) => x.id === anchor);
      q.tasks.splice(i < 0 ? q.tasks.length : i + 1, 0, t);
    });
    setView("Schedule");
    setCollapsed(new Set());
    setQuery("");
    setFocus(t.id);
    select(t.id);
  };
  const indent = (id: string, out: boolean) =>
    edit((q) => {
      const t = q.tasks.find((x) => x.id === id)!,
        siblings = q.tasks.filter((x) => x.parent === t.parent),
        i = siblings.findIndex((x) => x.id === id);
      if (out && t.parent)
        t.parent = q.tasks.find((x) => x.id === t.parent)!.parent;
      else if (!out && i > 0)
        t.parent = groupForChildren(q, siblings[i - 1].id);
    });
  const current = p.tasks.find((t) => t.id === selected);
  const jump = (id: string) => {
    setInspectorTab("Details");
    setReveal(id);
    setView("Schedule");
    select(id);
    setQuery("");
    setCollapsed(new Set());
    setInspecting(true);
  };
  const cancelDrag = useCallback(() => {
    previewId.current++;
    setPreview(null);
  }, []);
  const drag = (id: string, change: BarEdit, commit: boolean) => {
    const apply = (q: Project) => {
      Object.assign(
        q.tasks.find((task) => task.id === id)!,
        change,
      );
    };
    if (commit) {
      cancelDrag();
      edit(apply);
      return;
    }
    const n = ++previewId.current;
    const q = structuredClone(p);
    apply(q);
    void compute(q)
      .then((result) => {
        if (n === previewId.current) setPreview(result);
      })
      .catch((e) => {
        if (n === previewId.current) setError(e.message);
      });
  };
  const groups = new Set(p.tasks.map((t) => t.parent)),
    leaves = p.tasks.filter((t) => !groups.has(t.id)),
    roots = p.tasks.filter((t) => !t.parent),
    bounds = Object.values(s),
    start = bounds.reduce(
      (a, b) => (b.start < a ? b.start : a),
      bounds[0]?.start ?? today(),
    ),
    end = bounds.reduce(
      (a, b) => (b.finish > a ? b.finish : a),
      bounds[0]?.finish ?? today(),
    ),
    work = leaves.reduce((a, t) => a + t.days, 0),
    progress = Math.round(
      leaves.reduce((a, t) => a + t.progress * (work ? t.days : 1), 0) /
        (work || leaves.length || 1),
    );
  const remove = (target = current) => {
    if (
      !target ||
      !confirm("Delete “" + target.name + "” and its child tasks?")
    )
      return;
    edit((q) => {
      const ids = descendants(q, target.id);
      q.tasks = q.tasks.filter((t) => !ids.has(t.id));
      for (const t of q.tasks)
        t.links = t.links.filter((l) => !ids.has(l.from));
    });
    select(null);
  };
  const captureBaseline = () => {
    const id = uid();
    edit((q) => {
      q.baselines.push({
        id,
        name: "Baseline " + (q.baselines.length + 1),
        spans: Object.fromEntries(
          Object.entries(live.current.s).map(([k, v]) => [
            k,
            { start: v.start, finish: v.finish },
          ]),
        ),
      });
    });
    setBase(id);
  };
  const taskActions: TaskActions = (id) => {
    const task = p.tasks.find((t) => t.id === id)!;
    const group = groups.has(id);
    const siblings = p.tasks.filter((t) => t.parent === task.parent),
      position = siblings.findIndex((t) => t.id === id),
      previous = siblings[position - 1],
      next = siblings[position + 1];
    const swapWith = (neighbor: string) =>
      edit((q) => {
        const a = q.tasks.findIndex((t) => t.id === id),
          b = q.tasks.findIndex((t) => t.id === neighbor);
        [q.tasks[a], q.tasks[b]] = [q.tasks[b], q.tasks[a]];
      });
    const inspect = (tab: string) => {
      jump(id);
      setInspectorTab(tab);
    };
    return [
      { label: "Task details", run: () => inspect("Details") },
      {
        label: "Rename task",
        run: () => {
          jump(id);
          setFocus(id);
        },
      },
      ...(!group
        ? [
            { label: "Edit dependencies", run: () => inspect("Links") },
            { label: "Assign people", run: () => inspect("People") },
            {
              label:
                task.progress === 100 ? "Mark incomplete" : "Mark complete",
              run: () =>
                edit((q) => {
                  q.tasks.find((t) => t.id === id)!.progress =
                    task.progress === 100 ? 0 : 100;
                }),
            },
            {
              label: task.days
                ? "Convert to milestone"
                : "Convert to one-day task",
              run: () =>
                edit((q) => {
                  q.tasks.find((t) => t.id === id)!.days = task.days ? 0 : 1;
                }),
            },
          ]
        : []),
      null,
      {
        label: group ? "Duplicate group" : "Duplicate task",
        run: () =>
          edit((q) => {
            const ids = descendants(q, id),
              copies = q.tasks
                .filter((t) => ids.has(t.id))
                .map((t) => structuredClone(t));
            const newIds = new Map(copies.map((t) => [t.id, uid()]));
            for (const t of copies) {
              if (t.id === id) t.name += " (copy)";
              t.id = newIds.get(t.id)!;
              if (t.parent) t.parent = newIds.get(t.parent) ?? t.parent;
              for (const l of t.links) l.from = newIds.get(l.from) ?? l.from;
            }
            q.tasks.splice(
              q.tasks.findIndex((t) => t.id === id) + 1,
              0,
              ...copies,
            );
          }),
      },
      { label: "Add sibling task", run: () => add(id) },
      {
        label: "Add subtask",
        run: () => add(id, true),
      },
      {
        label: "Move up",
        disabled: !previous,
        run: () => swapWith(previous.id),
      },
      { label: "Move down", disabled: !next, run: () => swapWith(next.id) },
      {
        label: "Indent",
        disabled: !previous,
        run: () => indent(id, false),
      },
      { label: "Outdent", disabled: !task.parent, run: () => indent(id, true) },
      ...(group
        ? [
            {
              label: collapsed.has(id) ? "Expand group" : "Collapse group",
              run: () => {
                setView("Schedule");
                setCollapsed((old) => {
                  const value = new Set(old);
                  if (!value.delete(id)) value.add(id);
                  return value;
                });
              },
            },
          ]
        : []),
      null,
      {
        label: group ? "Delete group…" : "Delete task…",
        danger: true,
        run: () => remove(task),
      },
    ];
  };
  const projectMenu = () => [
    {
      label: "Project settings",
      run: () => {
        setLibrary(false);
        setView("Settings");
      },
    },
    { label: "Save", run: () => act("save") },
    { label: "Save as…", run: () => act("saveAs") },
    { label: "Print report…", run: () => act("print") },
    null,
    { label: "Recent projects", run: () => act("projects") },
    { label: "Open file…", run: () => act("open") },
    { label: "New project", run: () => act("new") },
  ];
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <img src={mark} alt="" width="36" height="36" />
          <div className="wordmark">
            LOOM<span>LINE</span>
            <small>WEAVING TIME</small>
          </div>
        </div>
        <nav>
          <button
            className="library-nav"
            aria-current={library ? "page" : undefined}
            onClick={() => act("projects")}
          >
            <Icon name="open" />
            Projects
          </button>
          {(Object.keys(views) as View[])
            .filter((x) => x !== "Settings")
            .map((x) => (
              <button
                key={x}
                aria-current={!library && view === x ? "page" : undefined}
                onClick={() => {
                  setLibrary(false);
                  setView(x);
                }}
              >
                <Icon name={views[x]} />
                {x}
              </button>
            ))}
        </nav>
        <div className="sidefoot">
          <button
            aria-current={!library && view === "Settings" ? "page" : undefined}
            onClick={() => {
              setLibrary(false);
              setView("Settings");
            }}
          >
            <Icon name="settings" /> Project settings
          </button>
          <div className="local">
            <i /> Local workspace
          </div>
        </div>
      </aside>
      <main>
        <header>
          <div className="breadcrumb">
            <button onClick={() => act("projects")}>Projects</button>{" "}
            <span>/</span> <b>{p.name}</b>
          </div>
          <div className="actions">
            <button
              aria-label={library ? "Create new document" : "New project"}
              title="New project"
              onClick={() => act("new")}
            >
              <Icon name="plus" /> New
            </button>
            <button title="Open project" onClick={() => act("open")}>
              <Icon name="open" /> Open
            </button>
            <button
              className="primary"
              title="Save project"
              onClick={() => act("save")}
            >
              <Icon name="save" /> Save
            </button>
          </div>
        </header>
        {library ? (
          <Projects
            entries={recents}
            current={p.name}
            example={sample && !modified}
            resume={() => setLibrary(false)}
            create={() => act("new")}
            open={() => act("open")}
            choose={(key) => void run(() => open(false, key))}
            forget={(key) =>
              void run(async () => {
                await forgetRecent(key);
                await refresh();
              })
            }
          />
        ) : (
          <>
            <section
              className="hero"
              tabIndex={0}
              {...menu(p.name, projectMenu)}
            >
              <div className="eyebrow">
                {view === "Settings" ? "Project settings" : view}{" "}
              </div>
              <h1>{p.name}</h1>
              <div className="meta">
                <span>
                  <Icon name="clock" />
                  {bounds.length
                    ? fmt(start) +
                      " – " +
                      fmt(end, {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })
                    : "Unscheduled"}
                </span>
                <i />{" "}
                <span>
                  <Icon name="people" />
                  {p.resources.length} people
                </span>
                <i />
                <span>{leaves.length} tasks</span>
              </div>
            </section>
            <div className="metrics">
              <div>
                <small>
                  Project progress <Icon name="schedule" />
                </small>
                <strong>
                  {progress}%{" "}
                  <i className="meter">
                    <i style={{ width: progress + "%" }} />
                  </i>
                </strong>
              </div>
              <div>
                <small>
                  Completed tasks <Icon name="check" />
                </small>
                <strong>
                  {leaves.filter((t) => t.progress === 100).length}{" "}
                  <em>/ {leaves.length}</em>
                </strong>
                <span className="metric-note">
                  {leaves.length
                    ? Math.round(
                        (100 *
                          leaves.filter((t) => t.progress === 100).length) /
                          leaves.length,
                      )
                    : 0}
                  % complete
                </span>
              </div>
              <div>
                <small>
                  Milestones <Icon name="flag" />
                </small>
                <strong>{leaves.filter((t) => !t.days).length}</strong>
                <span className="metric-note">
                  {leaves.find((t) => !t.days && t.progress < 100)?.name ??
                    "No pending milestones"}
                </span>
              </div>
              <div>
                <small>
                  Planned cost <Icon name="report" />
                </small>
                <strong>
                  {money(
                    roots.reduce((a, t) => a + s[t.id].cost, 0),
                    p,
                  )}
                </strong>
                <span className="metric-note">{p.currency}</span>
              </div>
            </div>
            {view === "Schedule" ? (
              <>
                <div className="toolbar">
                  <h2>
                    <Icon name="schedule" /> Schedule
                  </h2>
                  <div className="actions">
                    <label className="search">
                      <Icon name="search" />
                      <input
                        aria-label="Find task"
                        placeholder="Find task"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                      />
                    </label>
                    <button
                      className="icon"
                      aria-label="Undo"
                      disabled={!undo.current.length}
                      onClick={() => act("undo")}
                    >
                      <Icon name="undo" />
                    </button>
                    <button
                      className="icon"
                      aria-label="Redo"
                      disabled={!redo.current.length}
                      onClick={() => act("redo")}
                    >
                      <Icon name="redo" />
                    </button>
                    <select
                      aria-label="Timeline scale"
                      value={zoom}
                      onChange={(e) => setZoom(Number(e.target.value))}
                    >
                      <option value={28}>Days</option>
                      <option value={16}>Compact</option>
                      <option value={44}>Expanded</option>
                    </select>
                    <button
                      className="icon"
                      title="Task inspector"
                      aria-label="Toggle task inspector"
                      onClick={() => {
                        if (!selected && p.tasks[0]) select(p.tasks[0].id);
                        setInspecting(!inspecting);
                      }}
                    >
                      <Icon name="panel" />
                    </button>
                    <button className="primary" onClick={() => add()}>
                      <Icon name="plus" /> Add task
                    </button>
                  </div>
                </div>
                <div className="workspace">
                  <div
                    className="schedule-pane"
                    tabIndex={0}
                    {...menu("Schedule", () => [
                      { label: "Add task", run: () => add(null) },
                      {
                        label: critical
                          ? "Hide critical path"
                          : "Show critical path",
                        run: () => setCritical(!critical),
                      },
                      { label: "Capture baseline", run: captureBaseline },
                      null,
                      {
                        label: "Undo",
                        disabled: !undo.current.length,
                        run: () => act("undo"),
                      },
                      {
                        label: "Redo",
                        disabled: !redo.current.length,
                        run: () => act("redo"),
                      },
                    ])}
                  >
                    <Timeline
                      p={p}
                      s={preview ?? s}
                      selected={selected}
                      select={select}
                      inspect={() => setInspecting(true)}
                      collapsed={collapsed}
                      toggle={(id) =>
                        setCollapsed((v) => {
                          const a = new Set(v);
                          if (!a.delete(id)) a.add(id);
                          return a;
                        })
                      }
                      query={query}
                      zoom={zoom}
                      base={base}
                      rename={(id, v) =>
                        edit((q) => {
                          q.tasks.find((t) => t.id === id)!.name = v;
                        })
                      }
                      taskActions={taskActions}
                      add={add}
                      indent={indent}
                      stepHandle={(id, field, step) =>
                        edit((q) => {
                          const task = q.tasks.find((t) => t.id === id);
                          if (
                            !task ||
                            !task.days ||
                            q.tasks.some((t) => t.parent === id)
                          )
                            return false;
                          const next =
                            field === "days"
                              ? Math.max(1, Math.min(36500, task.days + step))
                              : Math.max(
                                  0,
                                  Math.min(100, task.progress + step),
                                );
                          if (next === task[field]) return false;
                          task[field] = next;
                        })
                      }
                      drag={drag}
                      cancel={cancelDrag}
                      focusId={focus}
                      consumeFocus={() => setFocus(null)}
                      origin={day(start) - 2}
                      critical={critical}
                      reveal={reveal}
                    />
                  </div>
                  {current && inspecting && (
                    <Inspector
                      key={current.id}
                      p={p}
                      t={current}
                      s={preview ?? s}
                      edit={edit}
                      close={() => setInspecting(false)}
                      remove={() => remove()}
                      tab={inspectorTab}
                      setTab={setInspectorTab}
                    />
                  )}
                </div>
                <div className="chartfoot">
                  <span>
                    <i className="key planned" /> Planned
                  </span>
                  <span>
                    <i className="key started" /> In progress
                  </span>
                  <span>
                    <i className="key complete" /> Complete
                  </span>
                  <label className="critical-toggle">
                    <input
                      type="checkbox"
                      checked={critical}
                      onChange={(e) => setCritical(e.target.checked)}
                    />{" "}
                    Critical path
                  </label>
                  <select
                    aria-label="Baseline"
                    value={base}
                    onChange={(e) => {
                      if (e.target.value === "new") {
                        captureBaseline();
                      } else setBase(e.target.value);
                    }}
                  >
                    <option value="">Baseline off</option>
                    {p.baselines.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                    <option value="new">Capture baseline…</option>
                  </select>
                </div>
              </>
            ) : view === "Workload" ? (
              <People
                taskActions={taskActions}
                p={p}
                s={s}
                edit={edit}
                jump={jump}
              />
            ) : view === "Dependencies" ? (
              <Network
                edit={edit}
                taskActions={taskActions}
                p={p}
                s={s}
                jump={jump}
              />
            ) : view === "Reports" ? (
              <Reports
                taskActions={taskActions}
                p={p}
                s={s}
                onError={setError}
                print={() => act("print")}
              />
            ) : (
              <Settings p={p} edit={edit} />
            )}
          </>
        )}
        <footer>
          <span>
            <i className={"statusdot " + (modified ? "dirty" : "")} />
            {modified ? "Unsaved changes" : message || "Ready"}
          </span>
          <span>
            {!library &&
            view === "Schedule" &&
            preview &&
            selected &&
            preview[selected]
              ? fmt(preview[selected].start) +
                " – " +
                fmt(preview[selected].finish) +
                " · " +
                preview[selected].reason
              : library
                ? "Projects"
                : view}
          </span>
        </footer>
      </main>
      {error && (
        <div role="alert" className="error">
          <span>{error}</span>
          <button onClick={() => setError("")} aria-label="Dismiss error">
            ×
          </button>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <MenuProvider>
    <App />
  </MenuProvider>,
);
