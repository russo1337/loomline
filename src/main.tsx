import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  day,
  descendants,
  emptyProject,
  example,
  makeTask,
  today,
  uid,
  type Project,
} from "./model";
import { schedule, type Schedule } from "./schedule";
import { desktop, browse, download, draft, serialize } from "./io";
import { Inspector, type Edit } from "./editor";
import { Timeline, fmt } from "./timeline";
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
  const [state, setState] = useState<State>(() => {
      const p = example();
      return { p, s: schedule(p) };
    }),
    { p, s } = state,
    live = useRef(state);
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
    await draft(dirty ? serialize(v.p) : null);
  };
  const edit: Edit = (fn) => {
    void run(async () => {
      const old = live.current,
        q = structuredClone(old.p);
      fn(q);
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
    reset(v, false);
    setMessage("Opened " + f.name);
    await remember(q, f.name, f.text);
  };
  const act = (name: string) => {
    if (
      ["save", "saveAs", "close", "open", "new", "print"].includes(name) &&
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
        if (desktop) {
          if (!(await desktop.save(text, name === "saveAs", v.p.name))) return;
        } else download(text, v.p.name + ".loomline", "application/json");
        saved.current = v.p;
        await persist(v);
        setMessage("Project saved");
        setSample(false);
        await remember(v.p, v.p.name + ".loomline", text);
        return;
      }
      if (name === "open" || name === "external")
        return open(name === "external");
      if (name === "new") {
        if (!safeReplace()) return;
        const q = emptyProject();
        await desktop?.adopt(false);
        if (!desktop) await draft(null);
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
        const q = JSON.parse(text);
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
  const add = () => {
    const t = makeTask(
      "New task",
      selected && s[selected] ? s[selected].start : today(),
    );
    const sibling = p.tasks.find((t) => t.id === selected);
    t.parent = sibling?.parent ?? null;
    edit((q) => {
      const i = q.tasks.findIndex((x) => x.id === selected);
      q.tasks.splice(i < 0 ? q.tasks.length : i + 1, 0, t);
    });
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
      else if (!out && i > 0) t.parent = siblings[i - 1].id;
    });
  const current = p.tasks.find((t) => t.id === selected);
  const jump = (id: string) => {
    setReveal(id);
    setView("Schedule");
    select(id);
    setQuery("");
    setCollapsed(new Set());
    setInspecting(true);
  };
  const drag = (id: string, start: string, commit: boolean) => {
    if (commit) {
      setPreview(null);
      edit((q) => {
        q.tasks.find((t) => t.id === id)!.start = start;
      });
      return;
    }
    const n = ++previewId.current,
      q = structuredClone(p);
    q.tasks.find((t) => t.id === id)!.start = start;
    void compute(q)
      .then((s) => {
        if (n === previewId.current) setPreview(s);
      })
      .catch((e) => setError(e.message));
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
  const remove = () => {
    if (
      !current ||
      !confirm("Delete “" + current.name + "” and its child tasks?")
    )
      return;
    edit((q) => {
      const ids = descendants(q, current.id);
      q.tasks = q.tasks.filter((t) => !ids.has(t.id));
      for (const t of q.tasks)
        t.links = t.links.filter((l) => !ids.has(l.from));
    });
    select(null);
  };
  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="9" fill="#ffcb24" />
            <path
              d="M7 20 16 8m-5 16L23 8m-6 16 8-11"
              stroke="#192980"
              strokeWidth="3"
              strokeLinecap="round"
            />
          </svg>
          Loomline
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
            <header>
              <div className="breadcrumb">
                <button onClick={() => act("projects")}>Projects</button>{" "}
                <span>/</span> <b>{p.name}</b>
              </div>
              <div className="actions">
                <button
                  aria-label="New project"
                  title="New project"
                  onClick={() => act("new")}
                >
                  <Icon name="plus" />
                </button>
                <button title="Open project" onClick={() => act("open")}>
                  <Icon name="open" /> Open
                </button>
                <button title="Save project" onClick={() => act("save")}>
                  <Icon name="save" /> Save
                </button>
              </div>
            </header>
            <section className="hero">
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
                <small>Project progress</small>
                <strong>
                  {progress}%{" "}
                  <i className="meter">
                    <i style={{ width: progress + "%" }} />
                  </i>
                </strong>
              </div>
              <div>
                <small>Completed tasks</small>
                <strong>
                  {leaves.filter((t) => t.progress === 100).length}{" "}
                  <em>/ {leaves.length}</em>
                </strong>
              </div>
              <div>
                <small>Milestones</small>
                <strong>{leaves.filter((t) => !t.days).length}</strong>
              </div>
              <div>
                <small>Planned cost</small>
                <strong>
                  {money(
                    roots.reduce((a, t) => a + s[t.id].cost, 0),
                    p,
                  )}
                </strong>
              </div>
            </div>
            {view === "Schedule" ? (
              <>
                <div className="toolbar">
                  <h2>Schedule</h2>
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
                    <button className="primary" onClick={add}>
                      <Icon name="plus" /> Add task
                    </button>
                  </div>
                </div>
                <div className="workspace">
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
                    add={add}
                    indent={indent}
                    drag={drag}
                    cancel={() => {
                      previewId.current++;
                      setPreview(null);
                    }}
                    focusId={focus}
                    consumeFocus={() => setFocus(null)}
                    origin={day(start) - 2}
                    critical={critical}
                    reveal={reveal}
                  />
                  {current && inspecting && (
                    <Inspector
                      key={current.id}
                      p={p}
                      t={current}
                      s={preview ?? s}
                      edit={edit}
                      close={() => setInspecting(false)}
                      remove={remove}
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
              <People p={p} s={s} edit={edit} jump={jump} />
            ) : view === "Dependencies" ? (
              <Network p={p} s={s} jump={jump} />
            ) : view === "Reports" ? (
              <Reports
                p={p}
                s={s}
                onError={setError}
                print={() => act("print")}
              />
            ) : (
              <Settings p={p} edit={edit} />
            )}
            <footer>
              <span>
                <i className={"statusdot " + (modified ? "dirty" : "")} />
                {modified ? "Unsaved changes" : message || "Ready"}
              </span>
              <span>
                {view === "Schedule" && preview && selected && preview[selected]
                  ? fmt(preview[selected].start) +
                    " – " +
                    fmt(preview[selected].finish) +
                    " · " +
                    preview[selected].reason
                  : view}
              </span>
            </footer>
          </>
        )}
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
createRoot(document.getElementById("root")!).render(<App />);
