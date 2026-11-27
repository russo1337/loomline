import {
  day,
  iso,
  ordered,
  validate,
  type Project,
  type Span,
} from "./model.ts";
export type Result = Span & {
  cost: number;
  progress: number;
  reason: string;
  work: number;
  critical: boolean;
};
export type Schedule = Record<string, Result>;
export function calendar(p: Project) {
  const weekdays = new Set(p.calendar.weekdays),
    holidays = new Set(p.calendar.holidays.map(day));
  const working = (n: number) =>
    weekdays.has((((n + 4) % 7) + 7) % 7) && !holidays.has(n);
  const next = (n: number) => {
    while (!working(n)) n++;
    return n;
  };
  const shift = (n: number, amount: number) => {
    const step = Math.sign(amount);
    for (let i = 0; i < Math.abs(amount); i++) {
      do {
        n += step;
      } while (!working(n));
    }
    return n;
  };
  return { working, next, shift };
}
export function schedule(p: Project): Schedule {
  validate(p);
  const { next, shift } = calendar(p),
    out: Schedule = Object.create(null);
  const tasks = new Map(p.tasks.map((t) => [t.id, t])),
    rates = new Map(p.resources.map((r) => [r.id, r.hourlyRate]));
  const following = new Map<string, string[]>(),
    counts = new Map<string, number>();
  for (const t of p.tasks) {
    counts.set(t.id, t.links.length);
    for (const l of t.links) {
      if (!following.has(l.from)) following.set(l.from, []);
      following.get(l.from)!.push(t.id);
    }
  }
  const queue = p.tasks.filter((t) => !t.links.length);
  for (let i = 0; i < queue.length; i++) {
    const t = queue[i];
    let start = next(day(t.start)),
      reason =
        start === day(t.start)
          ? "Planned start"
          : "First working day after the planned start";
    for (const l of t.links) {
      const pred = out[l.from];
      let earliest = l.type[0] === "S" ? day(pred.start) : day(pred.finish);
      if (l.type === "FS" && tasks.get(l.from)!.days > 0)
        earliest = shift(earliest, 1);
      earliest = shift(earliest, l.lag);
      if (l.type[1] === "F")
        earliest = shift(earliest, -Math.max(0, t.days - 1));
      if (earliest >= start) {
        start = earliest;
        reason =
          tasks.get(l.from)!.name +
          " · " +
          l.type +
          (l.lag ? " · lag " + l.lag + "d" : "");
      }
    }
    const work = t.days * p.calendar.hours;
    out[t.id] = {
      start: iso(start),
      finish: iso(shift(start, Math.max(0, t.days - 1))),
      work,
      critical: false,
      cost:
        t.fixedCost +
        work *
          t.assignments.reduce(
            (s, a) => s + (a.percent / 100) * rates.get(a.resource)!,
            0,
          ),
      progress: t.progress,
      reason,
    };
    for (const id of following.get(t.id) ?? []) {
      const n = counts.get(id)! - 1;
      counts.set(id, n);
      if (!n) queue.push(tasks.get(id)!);
    }
  }
  if (queue.length !== p.tasks.length)
    throw Error("This dependency would create a scheduling loop.");
  // Walk the precedence graph backwards to find tasks with zero scheduling float.
  const parents = new Set(p.tasks.map((t) => t.parent));
  const finish = queue.reduce(
    (end, t) =>
      parents.has(t.id) ? end : Math.max(end, day(out[t.id].finish)),
    -Infinity,
  );
  const latest = new Map<string, number>();
  for (let i = queue.length - 1; i >= 0; i--) {
    const t = queue[i];
    if (parents.has(t.id)) continue;
    const length = Math.max(0, t.days - 1);
    const limit = Math.min(
      latest.get(t.id) ?? Infinity,
      shift(finish, -length),
    );
    out[t.id].critical = limit === day(out[t.id].start);
    for (const link of t.links) {
      const pred = tasks.get(link.from)!;
      let bound = link.type[1] === "S" ? limit : shift(limit, length);
      bound = shift(bound, -link.lag);
      if (link.type === "FS" && pred.days > 0) bound = shift(bound, -1);
      if (link.type[0] === "F")
        bound = shift(bound, -Math.max(0, pred.days - 1));
      latest.set(pred.id, Math.min(latest.get(pred.id) ?? Infinity, bound));
    }
  }
  const groups = new Map<string, Result[]>();
  for (const t of ordered(p).reverse()) {
    const kids = groups.get(t.id);
    if (kids) {
      const work = kids.reduce((s, x) => s + x.work, 0);
      out[t.id] = {
        start: kids.reduce(
          (s, x) => (s < x.start ? s : x.start),
          kids[0].start,
        ),
        finish: kids.reduce(
          (s, x) => (s > x.finish ? s : x.finish),
          kids[0].finish,
        ),
        work,
        critical: kids.some((r) => r.critical),
        cost: t.fixedCost + kids.reduce((s, x) => s + x.cost, 0),
        progress: Math.round(
          kids.reduce((s, x) => s + x.progress * (work ? x.work : 1), 0) /
            (work || kids.length),
        ),
        reason: "Dates follow the tasks in this group",
      };
    }
    if (t.parent) {
      if (!groups.has(t.parent)) groups.set(t.parent, []);
      groups.get(t.parent)!.push(out[t.id]);
    }
  }
  return out;
}
export function workload(p: Project, s: Schedule, id: string) {
  const { working } = calendar(p),
    parents = new Set(p.tasks.map((t) => t.parent)),
    days = new Map<number, { percent: number; ids: string[] }>();
  for (const t of p.tasks) {
    const a = t.assignments.find((x) => x.resource === id);
    if (!a || parents.has(t.id) || !t.days) continue;
    for (let d = day(s[t.id].start); d <= day(s[t.id].finish); d++)
      if (working(d)) {
        const cell = days.get(d) ?? { percent: 0, ids: [] };
        cell.percent += a.percent;
        cell.ids.push(t.id);
        days.set(d, cell);
      }
  }
  return [...days].sort(([a], [b]) => a - b);
}
