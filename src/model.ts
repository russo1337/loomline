export type Relation = "FS" | "SS" | "FF" | "SF";
export type Link = { from: string; type: Relation; lag: number };
export type Task = {
  id: string;
  name: string;
  parent: string | null;
  start: string;
  days: number;
  progress: number;
  links: Link[];
  assignments: { resource: string; percent: number }[];
  fixedCost: number;
  notes: string;
  fields: Record<string, string>;
};
export type Resource = {
  id: string;
  name: string;
  role: string;
  capacity: number;
  hourlyRate: number;
};
export type Span = { start: string; finish: string };
export type Baseline = {
  id: string;
  name: string;
  spans: Record<string, Span>;
};
export type Project = {
  formatVersion: 1;
  id: string;
  name: string;
  currency: string;
  calendar: {
    id: string;
    weekdays: number[];
    holidays: string[];
    hours: number;
  };
  tasks: Task[];
  resources: Resource[];
  baselines: Baseline[];
};
export const uid = () => crypto.randomUUID();
export const day = (date: string) => Date.parse(date + "T00:00:00Z") / 86400000;
export const iso = (n: number) =>
  new Date(n * 86400000).toISOString().slice(0, 10);
export const today = () => {
  const d = new Date();
  return iso(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000);
};
export const makeTask = (name: string, start: string): Task => ({
  id: uid(),
  name,
  start,
  days: 1,
  parent: null,
  progress: 0,
  links: [],
  assignments: [],
  fixedCost: 0,
  notes: "",
  fields: {},
});
export const emptyProject = (): Project => ({
  formatVersion: 1,
  id: uid(),
  name: "Untitled project",
  currency: "USD",
  calendar: { id: uid(), weekdays: [1, 2, 3, 4, 5], holidays: [], hours: 8 },
  tasks: [],
  resources: [],
  baselines: [],
});
export function example(): Project {
  const p = emptyProject();
  p.name = "Harbor House opening";
  p.resources = ["Alex Morgan", "Sam Rivera", "Jules Park"].map((name, i) => ({
    id: uid(),
    name,
    role: ["Project lead", "Designer", "Coordinator"][i],
    capacity: 100,
    hourlyRate: [85, 70, 60][i],
  }));
  let phase: Task | undefined, previous: Task | undefined;
  const items: [string, number, number][] = [
    ["Discovery", -1, 0],
    ["Site walkthrough", 2, 100],
    ["Visitor research", 4, 100],
    ["Opening brief", 3, 70],
    ["Design & preparation", -1, 0],
    ["Wayfinding concepts", 5, 35],
    ["Exhibition layout", 6, 15],
    ["Print production", 4, 0],
    ["Opening week", -1, 0],
    ["Team rehearsal", 2, 0],
    ["Doors open", 0, 0],
  ];
  for (const [name, days, progress] of items) {
    const t = makeTask(name, today());
    p.tasks.push(t);
    if (days < 0) {
      phase = t;
      continue;
    }
    Object.assign(t, { days, progress, parent: phase?.id ?? null });
    if (previous)
      t.links = [
        {
          from: previous.id,
          type: name === "Exhibition layout" ? "SS" : "FS",
          lag: 0,
        },
      ];
    t.assignments = [
      { resource: p.resources[p.tasks.length % 3].id, percent: 100 },
    ];
    previous = t;
  }
  return p;
}
export const children = (p: Project, id: string) =>
  p.tasks.filter((t) => t.parent === id);
// A group rolls up its children. Keep the original task as a leaf so its
// assignments, dependencies and baseline references keep their original ID.
export function groupForChildren(p: Project, taskId: string): string {
  if (p.tasks.some((t) => t.parent === taskId)) return taskId;
  const index = p.tasks.findIndex((t) => t.id === taskId);
  if (index < 0) throw Error("The target task no longer exists.");
  const task = p.tasks[index];
  const group = makeTask(task.name + " (group)", task.start);
  group.parent = task.parent;
  task.parent = group.id;
  p.tasks.splice(index, 0, group);
  return group.id;
}
export function descendants(p: Project, id: string): Set<string> {
  const set = new Set([id]);
  for (const t of ordered(p)) if (t.parent && set.has(t.parent)) set.add(t.id);
  return set;
}
export function ordered(p: Project): Task[] {
  const groups = new Map<string | null, Task[]>();
  for (const t of p.tasks) {
    if (!groups.has(t.parent)) groups.set(t.parent, []);
    groups.get(t.parent)!.push(t);
  }
  const stack = [...(groups.get(null) ?? [])].reverse(),
    out: Task[] = [];
  while (stack.length) {
    const t = stack.pop()!;
    out.push(t);
    const list = groups.get(t.id) ?? [];
    for (let i = list.length - 1; i >= 0; i--) stack.push(list[i]);
  }
  return out;
}
const goodDate = (s: unknown): s is string =>
  typeof s === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(s) &&
  Number.isFinite(day(s)) &&
  iso(day(s)) === s;
const str = (x: unknown) => typeof x === "string";
const num = (x: unknown, min: number, max: number) =>
  typeof x === "number" && Number.isFinite(x) && x >= min && x <= max;
const unique = (ids: string[]) =>
  ids.every((x) => str(x) && x.length > 0) && new Set(ids).size === ids.length;
export function validate(p: Project) {
  if (p?.formatVersion !== 1)
    throw Error("This document needs a supported Loomline format version (1).");
  const fail = (s: string): never => {
    throw Error("Invalid project: " + s);
  };
  if (
    !str(p.name) ||
    !p.id ||
    !str(p.id) ||
    !/^([A-Z]{3})$/.test(p.currency) ||
    !Array.isArray(p.tasks) ||
    !Array.isArray(p.resources) ||
    !Array.isArray(p.baselines)
  )
    fail("document header");
  const c = p.calendar;
  if (
    !c ||
    !str(c.id) ||
    !Array.isArray(c.weekdays) ||
    !c.weekdays.length ||
    !c.weekdays.every((x) => Number.isInteger(x) && num(x, 0, 6)) ||
    !Array.isArray(c.holidays) ||
    !c.holidays.every(goodDate) ||
    !num(c.hours, 0.01, 24)
  )
    fail("work calendar");
  if (
    !unique(p.tasks.map((t) => t.id)) ||
    !unique(p.resources.map((r) => r.id)) ||
    !unique(p.baselines.map((b) => b.id))
  )
    fail("duplicate or empty ID");
  const ids = new Set(p.tasks.map((t) => t.id)),
    rs = new Set(p.resources.map((r) => r.id)),
    parents = new Set(p.tasks.map((t) => t.parent));
  for (const r of p.resources)
    if (
      !str(r.name) ||
      !str(r.role) ||
      !num(r.capacity, 0, 10000) ||
      !num(r.hourlyRate, 0, 1e9)
    )
      fail("resource");
  for (const t of p.tasks) {
    if (
      !str(t.name) ||
      !goodDate(t.start) ||
      !Number.isInteger(t.days) ||
      !num(t.days, 0, 36500) ||
      !num(t.progress, 0, 100) ||
      !num(t.fixedCost, 0, 1e15) ||
      !str(t.notes) ||
      !t.fields ||
      typeof t.fields !== "object" ||
      Array.isArray(t.fields) ||
      !Object.values(t.fields).every(str)
    )
      fail("task properties");
    if (t.parent !== null && !ids.has(t.parent)) fail("missing parent");
    if (
      !Array.isArray(t.links) ||
      !t.links.every(
        (l) =>
          ids.has(l.from) &&
          ["SS", "FS", "SF", "FF"].includes(l.type) &&
          Number.isInteger(l.lag) &&
          Math.abs(l.lag) <= 36500 &&
          !parents.has(l.from) &&
          !parents.has(t.id),
      )
    )
      fail("dependency must connect individual tasks");
    if (
      !Array.isArray(t.assignments) ||
      !unique(t.assignments.map((a) => a.resource)) ||
      !t.assignments.every(
        (a) => rs.has(a.resource) && num(a.percent, 0, 10000),
      )
    )
      fail("assignment");
  }
  if (ordered(p).length !== p.tasks.length) fail("circular hierarchy");
  for (const b of p.baselines)
    if (
      !str(b.name) ||
      !b.spans ||
      typeof b.spans !== "object" ||
      Array.isArray(b.spans) ||
      !Object.values(b.spans).every(
        (s) => goodDate(s.start) && goodDate(s.finish) && s.start <= s.finish,
      )
    )
      fail("baseline");
}
