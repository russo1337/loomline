import assert from "node:assert/strict";
import test from "node:test";
import {
  emptyProject,
  example,
  makeTask,
  ordered,
  validate,
} from "../src/model.ts";
import { schedule, workload } from "../src/schedule.ts";
const make = () => {
  const p = emptyProject();
  p.tasks = [
    makeTask("Fabrication", "2026-11-27"),
    makeTask("Inspection", "2026-11-02"),
  ];
  return p;
};
test("dependencies use working days, exceptions, lag and inclusive finish dates", () => {
  const p = make(),
    [a, b] = p.tasks;
  a.days = 2;
  p.calendar.holidays = ["2026-11-30"];
  for (const [type, lag, start] of [
    ["FS", 0, "2026-12-02"],
    ["FS", -1, "2026-12-01"],
    ["SS", 1, "2026-12-01"],
    ["FF", 0, "2026-11-27"],
    ["SF", 0, "2026-11-26"],
  ]) {
    b.days = 2;
    b.links = [{ from: a.id, type, lag }];
    const s = schedule(p);
    assert.equal(s[a.id].finish, "2026-12-01");
    assert.equal(s[b.id].start, start);
  }
});
test("cost, overload, group rollup and milestone dates survive JSON round trip", () => {
  const p = make(),
    [a, b] = p.tasks;
  p.resources = [
    { id: "r", name: "Em", role: "Lead", capacity: 100, hourlyRate: 50 },
  ];
  a.assignments = [{ resource: "r", percent: 75 }];
  b.start = a.start;
  b.assignments = [{ resource: "r", percent: 50 }];
  a.fixedCost = 20;
  const parent = makeTask("Phase", a.start);
  p.tasks.unshift(parent);
  a.parent = b.parent = parent.id;
  const m = makeTask("Approval", a.start);
  m.days = 0;
  m.links = [{ from: a.id, type: "FF", lag: 0 }];
  p.tasks.push(m);
  const s = schedule(p);
  assert.equal(s[parent.id].cost, 520);
  assert.equal(workload(p, s, "r")[0][1].percent, 125);
  assert.equal(s[m.id].finish, a.start);
  p.baselines = [
    {
      id: "b",
      name: "Original",
      spans: { [a.id]: { start: a.start, finish: a.start } },
    },
  ];
  a.fields = { Vendor: "Ferry" };
  a.notes = "Résumé";
  const copy = JSON.parse(JSON.stringify(p));
  assert.deepEqual(copy, p);
  assert.deepEqual(schedule(copy), s);
});
test("invalid dates, future formats, orphan references and cycles fail validation", () => {
  for (const mutate of [
    (p) => (p.formatVersion = 2),
    (p) => (p.tasks[0].start = "2026-02-30"),
    (p) => (p.tasks[0].parent = "absent"),
    (p) => (p.tasks[0].parent = p.tasks[0].id),
    (p) => (p.calendar.weekdays = []),
    (p) => (p.tasks[0].assignments = [{ resource: "absent", percent: 100 }]),
    (p) => {
      p.tasks.forEach(
        (t, i) => (t.links = [{ from: p.tasks[1 - i].id, type: "FS", lag: 0 }]),
      );
    },
  ]) {
    const p = make();
    mutate(p);
    assert.throws(() => schedule(p));
  }
});
test("sample has a valid stable outline and large chains schedule without recursion", () => {
  const p = example();
  validate(p);
  assert.equal(ordered(p).length, p.tasks.length);
  assert.equal(Object.keys(schedule(p)).length, p.tasks.length);
  p.tasks = Array.from({ length: 5000 }, (_, i) => ({
    ...makeTask("Task " + i, "2026-01-01"),
    id: "t" + i,
    links: i ? [{ from: "t" + (i - 1), type: "FS", lag: 0 }] : [],
  }));
  assert.equal(Object.keys(schedule(p)).length, 5000);
});
test("backward pass identifies zero float along a chain and spare time on a parallel task", () => {
  const p = make(),
    [a, b] = p.tasks;
  b.days = 2;
  b.links = [{ from: a.id, type: "FS", lag: 0 }];
  const other = makeTask("Independent", a.start);
  p.tasks.push(other);
  const s = schedule(p);
  assert.equal(s[a.id].critical, true);
  assert.equal(s[b.id].critical, true);
  assert.equal(s[other.id].critical, false);
});
