import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { expect } from "@playwright/test";
import { emptyProject, makeTask } from "../src/model.ts";
import { schedule, workload } from "../src/schedule.ts";

export async function checkContextMenuFixes(app, page, file) {
  const p = emptyProject();
  p.name = "Grouping and parallel links";
  const lead = makeTask("Fabrication", "2026-11-30");
  Object.assign(lead, {
    days: 3,
    progress: 75,
    assignments: [{ resource: "lead", percent: 100 }],
  });
  const inspect = makeTask("Inspection", lead.start);
  inspect.links = [
    { from: lead.id, type: "SS", lag: 1 },
    { from: lead.id, type: "FF", lag: 1 },
  ];
  p.tasks.push(lead, inspect);
  p.resources.push({
    id: "lead",
    name: "Pat",
    role: "Lead",
    capacity: 100,
    hourlyRate: 50,
  });
  p.baselines.push({
    id: "base",
    name: "Original",
    spans: { [lead.id]: { start: lead.start, finish: "2026-12-02" } },
  });
  await writeFile(file, JSON.stringify(p));
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, file);
  await page.evaluate(() => {
    window.confirm = () => true;
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const action = (name) =>
    page.getByRole("menuitem", { name, exact: true }).click();
  await button("Open").click();
  await expect(page.getByRole("heading", { name: p.name })).toBeVisible();
  const save = async () => {
    await button("Save").click();
    await expect(
      page.getByText("Project saved", { exact: true }),
    ).toBeVisible();
    return JSON.parse(await readFile(file, "utf8"));
  };
  for (const [entry, target] of [
    ["Add subtask", lead],
    ["Indent", inspect],
  ]) {
    await button(target.name).click({ button: "right" });
    await action(entry);
    await expect(button("Fabrication (group)")).toBeVisible();
    const q = await save();
    const retained = q.tasks.find((t) => t.id === lead.id);
    assert.deepEqual({ ...retained, parent: null }, lead);
    const group = q.tasks.find((t) => t.id === retained.parent);
    assert.equal(group.parent, null);
    assert.equal(q.tasks.filter((t) => t.parent === group.id).length, 2);
    const s = schedule(q);
    assert.equal(s[lead.id].cost, 1200);
    assert.equal(s[lead.id].progress, 75);
    assert.deepEqual(workload(q, s, "lead"), workload(p, schedule(p), "lead"));
    assert.deepEqual(q.baselines, p.baselines);
    await button("Undo").click();
    await expect(button("Fabrication (group)")).toHaveCount(0);
  }
  await button(inspect.name).click({ button: "right" });
  await action("Edit dependencies");
  await page
    .locator(".lineitem")
    .filter({ hasText: "SS" })
    .getByRole("button", { name: "Remove dependency" })
    .click();
  const assertRemaining = async () => {
    const q = await save();
    assert.deepEqual(q.tasks.find((t) => t.id === inspect.id).links, [
      inspect.links[1],
    ]);
    assert.equal(schedule(q)[inspect.id].finish, "2026-12-03");
  };
  await assertRemaining();
  await button("Undo").click();
  await button("Dependencies").click();
  const edge = page.locator(
    'g[aria-label="Fabrication → Inspection (SS, lag 1)"]',
  );
  await edge.focus();
  await page.keyboard.press("Shift+F10");
  await action("Remove dependency");
  await expect(edge).toHaveCount(0);
  await assertRemaining();
}
