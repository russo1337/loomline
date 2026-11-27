import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { emptyProject, makeTask } from "../src/model.ts";
import { schedule } from "../src/schedule.ts";
const [stage, file] = process.argv.slice(2);
let p;
if (stage === "create") {
  p = emptyProject();
  p.name = "Autumn opening";
  const a = makeTask("Prepare", "2026-10-30"),
    b = makeTask("Open", "2026-10-30");
  a.days = 2;
  p.calendar.holidays = ["2026-11-02"];
  p.resources.push({
    id: "coordinator",
    name: "Émilie",
    role: "Coordinator",
    capacity: 100,
    hourlyRate: 50,
  });
  a.assignments.push({ resource: "coordinator", percent: 50 });
  a.fields = { Location: "Zürich" };
  b.days = 0;
  b.links.push({ from: a.id, type: "FS", lag: 0 });
  p.tasks.push(a, b);
  const s = schedule(p);
  p.baselines.push({
    id: "opening",
    name: "Opening plan",
    spans: { [a.id]: { start: s[a.id].start, finish: s[a.id].finish } },
  });
} else p = JSON.parse(await readFile(file, "utf8"));
const [a, b] = p.tasks;
if (stage === "edit") {
  a.days = 3;
  a.progress = 50;
}
const s = schedule(p),
  changed = stage !== "create";
assert.equal(s[a.id].start, "2026-10-30");
assert.equal(s[a.id].finish, changed ? "2026-11-04" : "2026-11-03");
assert.equal(s[b.id].start, changed ? "2026-11-05" : "2026-11-04");
assert.equal(s[a.id].cost, changed ? 600 : 400);
assert.equal(a.progress, changed ? 50 : 0);
assert.equal(a.fields.Location, "Zürich");
assert.equal(p.resources[0].name, "Émilie");
assert.deepEqual(p.baselines[0].spans[a.id], {
  start: "2026-10-30",
  finish: "2026-11-03",
});
if (stage !== "verify")
  await writeFile(file, JSON.stringify(p, null, 2) + "\n");
