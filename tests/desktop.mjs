import { checkBarGestures } from "./bar-gestures.mjs";
import { checkLibraryFixes } from "./library-regressions.mjs";
import { checkContextMenuFixes } from "./context-menu-regressions.mjs";
import { _electron as electron, expect } from "@playwright/test";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
const dir = await mkdtemp(path.join(tmpdir(), "loomline-desktop-"));
const file = path.join(dir, "Opening.loomline"),
  errors = [];
const launch = () =>
  electron.launch({
    executablePath: process.env.LOOMLINE_BINARY,
    args: [
      ...(process.env.CI && process.platform === "linux"
        ? ["--no-sandbox"]
        : []),
      "--user-data-dir=" + dir,
      ...(process.env.LOOMLINE_BINARY ? [] : ["."]),
    ],
    timeout: 30000,
  });
let app;
try {
  app = await launch();
  let page = await app.firstWindow();
  page.on("pageerror", (e) => errors.push(e.message));
  const library = () =>
    page
      .getByRole("navigation")
      .getByRole("button", { name: "Projects", exact: true })
      .click();
  await expect(
    page.getByRole("heading", { name: "Recent projects" }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Harbor House opening", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Harbor House opening" }),
  ).toBeVisible();
  if (process.env.LOOMLINE_SCREENSHOT)
    await page.screenshot({ path: process.env.LOOMLINE_SCREENSHOT });
  const action = (name) => page.getByRole("menuitem", { name, exact: true });
  const discovery = page.getByRole("button", {
    name: "Discovery",
    exact: true,
  });
  await discovery.focus();
  await page.keyboard.press("Shift+F10");
  await expect(
    page.getByRole("menu", { name: "Discovery", exact: true }),
  ).toBeVisible();
  await expect(action("Indent")).toBeDisabled();
  await page.keyboard.press("End");
  await expect(action("Delete group…")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(discovery).toBeFocused();
  await discovery.click({ button: "right" });
  await action("Duplicate group").click();
  await expect(
    page.getByRole("button", { name: "Discovery (copy)", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page
    .getByRole("button", { name: /^Visitor research, / })
    .click({ button: "right" });
  await action("Edit dependencies").click();
  await expect(page.locator(".inspector h2")).toHaveText("Visitor research");
  await expect(
    page.getByRole("button", { name: "Add dependency", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Close inspector" }).click();
  const bar = page.getByRole("button", { name: /^Site walkthrough, / });
  const before = await bar.getAttribute("aria-label");
  const successor = page.getByRole("button", { name: /^Visitor research, / });
  const oldSuccessor = await successor.getAttribute("aria-label");
  const box = await bar.boundingBox();
  await page.mouse.move(box.x + 4, box.y + 5);
  await page.mouse.down();
  await page.mouse.move(box.x + 4 + 7 * 28, box.y + 5, { steps: 5 });
  await expect(bar).not.toHaveAttribute("aria-label", before);
  await page.mouse.up();
  await expect(successor).not.toHaveAttribute("aria-label", oldSuccessor);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(successor).toHaveAttribute("aria-label", oldSuccessor);
  await expect(bar).toHaveAttribute("aria-label", before);
  await page.getByRole("button", { name: "Discovery", exact: true }).focus();
  await page.keyboard.press("Enter");
  const nameInput = page.getByRole("textbox", {
    name: "Task name",
    exact: true,
  });
  await nameInput.fill("Keyboard group test");
  await nameInput.press("Enter");
  const keyboardTask = page.getByRole("button", {
    name: "Keyboard group test",
    exact: true,
  });
  await keyboardTask.focus();
  await page.keyboard.press("Alt+ArrowRight");
  await expect(
    keyboardTask.locator('xpath=ancestor::*[@role="row"]'),
  ).toHaveAttribute("aria-level", "2");
  await page.keyboard.press("Alt+ArrowLeft");
  await expect(
    keyboardTask.locator('xpath=ancestor::*[@role="row"]'),
  ).toHaveAttribute("aria-level", "1");
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Task name", exact: true })
    .fill("Final inspection");
  await page
    .getByRole("textbox", { name: "Task name", exact: true })
    .press("Enter");
  await expect(
    page.getByRole("button", { name: "Final inspection", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "New task", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await page.getByLabel("Baseline", { exact: true }).selectOption("new");
  await expect(page.getByLabel("Baseline", { exact: true })).toHaveValue(/.+/);
  await app.evaluate(({ dialog }, file) => {
    dialog.showSaveDialog = async () => ({ filePath: file, canceled: false });
  }, file);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Project saved", { exact: true })).toBeVisible();
  const data = JSON.parse(await readFile(file, "utf8"));
  if (
    !data.tasks.some((t) => t.name === "Final inspection") ||
    data.baselines.length !== 1
  )
    throw Error("Save did not preserve edits");
  await page.getByRole("button", { name: "Workload", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Team capacity" }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Alex Morgan/ }).click();
  await page
    .getByRole("button", { name: /Alex Morgan/ })
    .click({ button: "right" });
  await action("Edit person").click();
  await expect(
    page.getByRole("textbox", { name: "Name", exact: true }),
  ).toBeFocused();
  const capacity = page.getByRole("spinbutton", {
    name: "Capacity (%)",
    exact: true,
  });
  await capacity.fill("20");
  await capacity.press("Enter");
  await expect(
    page.getByRole("heading", { name: "Over capacity", exact: true }),
  ).toBeVisible();
  const conflict = page.locator(".overload button").first(),
    taskName = await conflict.innerText();
  await conflict.click();
  await expect(page.locator(".inspector h2")).toHaveText(taskName);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await page.getByRole("button", { name: "Dependencies", exact: true }).click();
  await expect(
    page.getByRole("button", { name: /Final inspection/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Reports", exact: true }).click();
  await expect(
    page.getByRole("cell", { name: "Final inspection" }),
  ).toBeVisible();
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      filePaths: [file],
      canceled: false,
    });
  }, file);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByText("Opened Opening.loomline")).toBeVisible();
  await writeFile(
    path.join(dir, "future.loomline"),
    JSON.stringify({ ...data, formatVersion: 99 }),
  );
  await app.evaluate(
    ({ dialog }, file) => {
      dialog.showOpenDialog = async () => ({
        filePaths: [file],
        canceled: false,
      });
    },
    path.join(dir, "future.loomline"),
  );
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("format version");
  await page.getByRole("button", { name: "Dismiss error" }).click();
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await expect(async () => {
    const recovered = JSON.parse(
      JSON.parse(await readFile(path.join(dir, "recovery.json"), "utf8")).text,
    );
    expect(recovered.tasks.length).toBe(data.tasks.length + 1);
  }).toPass({ timeout: 5000 });
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBoxSync = () => 1;
  });
  await app.close();
  app = await launch();
  page = await app.firstWindow();
  await expect(
    page.getByText("Unsaved changes", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "New task", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Project saved", { exact: true })).toBeVisible();
  await app.close();
  app = await launch();
  page = await app.firstWindow();
  await expect(page.locator(".file-list li")).toHaveCount(1);
  await page.locator(".file-row").click({ button: "right" });
  await action("Open project").click();
  await expect(page.getByText("Opened Opening.loomline")).toBeVisible();
  const second = path.join(dir, "Studio.loomline");
  await writeFile(
    second,
    JSON.stringify({ ...data, id: "studio", name: "Studio build" }),
  );
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      filePaths: [file],
      canceled: false,
    });
  }, second);
  await page.getByRole("button", { name: "Open", exact: true }).click();
  await library();
  await expect(page.locator(".file-row").first()).toContainText("Studio build");
  await page.locator(".file-row").last().click();
  await expect(page.getByText("Opened Opening.loomline")).toBeVisible();
  await page.getByRole("button", { name: "Add task", exact: true }).click();
  await library();
  await page.evaluate(() => {
    window.confirm = () => false;
  });
  await page.locator(".file-row").filter({ hasText: "Studio build" }).click();
  await expect(
    page.getByRole("heading", { name: "Recent projects" }),
  ).toBeVisible();
  if (process.env.LOOMLINE_LIBRARY_SCREENSHOT)
    await page.screenshot({ path: process.env.LOOMLINE_LIBRARY_SCREENSHOT });
  await rm(second);
  await page.locator(".file-row").filter({ hasText: "Studio build" }).click();
  await expect(page.getByRole("alert")).toContainText("locate");
  await page.getByRole("button", { name: "Dismiss error" }).click();
  await page
    .getByRole("button", { name: "Remove Studio build from recents" })
    .click();
  await expect(page.locator(".file-list li")).toHaveCount(1);
  await page.locator(".continue-project button").click();
  await expect(
    page.getByText("Unsaved changes", { exact: true }),
  ).toBeVisible();
  await checkContextMenuFixes(
    app,
    page,
    path.join(dir, "context-regression.loomline"),
  );
  await checkLibraryFixes(app, page);
  await checkBarGestures(app, page, path.join(dir, "bar-gestures.loomline"), data);
  if (errors.length) throw Error(errors.join("\n"));
  console.log(
    "Desktop editing, undo, baseline, file exchange, recovery and navigation passed.",
  );
} finally {
  if (app) {
    await app
      .evaluate(({ dialog }) => {
        dialog.showMessageBoxSync = () => 1;
      })
      .catch(() => {});
    await app.close().catch(() => {});
  }
  await rm(dir, { recursive: true, force: true });
}
