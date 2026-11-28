import { expect } from "@playwright/test";
import { emptyProject } from "../src/model.ts";

export async function checkLibraryFixes(app, page) {
  await page.getByRole("button", { name: "Project settings" }).click();
  const field = page.getByLabel("Project name", { exact: true });
  await field.fill("Committed before navigation");
  await expect(field).toBeFocused();
  await app.evaluate(({ Menu }) => {
    const file = Menu.getApplicationMenu().items.find(
      (item) => item.label === "File",
    );
    file.submenu.items.find((item) => item.label === "Projects").click();
  });
  await page.locator(".continue-project button").click();
  await expect(field).toHaveValue("Committed before navigation");

  // Use Chromium without the desktop preload to exercise the browser file
  // picker and real IndexedDB transactions in an isolated storage partition.
  const next = app.waitForEvent("window");
  await app.evaluate(async ({ BrowserWindow }, url) => {
    const win = new BrowserWindow({
      webPreferences: { partition: "library-test", sandbox: true },
    });
    await win.loadURL(url);
  }, page.url());
  const browser = await next;
  await expect(
    browser.getByRole("heading", { name: "Recent projects" }),
  ).toBeVisible();
  const project = emptyProject();
  await browser.evaluate(async (project) => {
    const done = (request) =>
      new Promise((resolve, reject) => {
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    await done(indexedDB.deleteDatabase("loomline-library"));
    const req = indexedDB.open("loomline-library", 1);
    req.onupgradeneeded = () =>
      req.result.createObjectStore("projects", { keyPath: "key" });
    const db = await done(req),
      tx = db.transaction("projects", "readwrite");
    for (let i = 0; i < 26; i++) {
      const key = "old-" + i,
        name = "Old " + i;
      tx.objectStore("projects").put({
        key,
        name,
        location: key + ".loomline",
        opened: i,
        text: JSON.stringify({ ...project, id: key, name }),
      });
    }
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = reject;
    });
    db.close();
  }, project);
  await browser.reload();
  const files = browser.locator(".file-row");
  await expect(files).toHaveCount(24);
  await expect(files.first()).toContainText("Old 25");
  await expect(files.last()).toContainText("Old 2");
  await files.first().click();
  await expect(
    browser.getByRole("heading", { name: "Old 25", exact: true }),
  ).toBeVisible();
  const library = () =>
    browser
      .locator("nav")
      .getByRole("button", { name: "Projects", exact: true })
      .click();
  await library();
  for (const name of ["Original", "Revised"]) {
    const chooser = browser.waitForEvent("filechooser");
    await browser
      .getByRole("button", { name: "Open file", exact: true })
      .click();
    await (
      await chooser
    ).setFiles({
      name: name + ".loomline",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ ...project, name })),
    });
    await expect(
      browser.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
    await library();
  }
  await expect(files).toHaveCount(24);
  await files.filter({ hasText: "Original.loomline" }).click();
  await expect(
    browser.getByRole("heading", { name: "Original", exact: true }),
  ).toBeVisible();
  await browser.getByRole("button", { name: "Project settings" }).click();
  await browser
    .getByLabel("Project name", { exact: true })
    .fill("Renamed original");
  await browser.evaluate(() => {
    HTMLAnchorElement.prototype.click = () => {};
    window.snapshotReads = 0;
    for (const method of ["get", "getAll", "openCursor"]) {
      const original = IDBObjectStore.prototype[method];
      IDBObjectStore.prototype[method] = function (...args) {
        if (this.name === "snapshots") window.snapshotReads++;
        return original.apply(this, args);
      };
    }
  });
  await browser.getByRole("button", { name: "Save", exact: true }).click();
  await library();
  await expect(files).toHaveCount(24);
  await expect(files.first()).toContainText("Renamed original");
  await expect(files.first()).toContainText("Original.loomline");
  expect(await browser.evaluate(() => window.snapshotReads)).toBe(0);
  await files.filter({ hasText: "Revised.loomline" }).click();
  await expect(
    browser.getByRole("heading", { name: "Revised", exact: true }),
  ).toBeVisible();
  await library();
  await browser
    .getByRole("button", { name: "Remove Revised from recents" })
    .click();
  await expect(files).toHaveCount(23);
  const counts = await browser.evaluate(async () => {
    const req = indexedDB.open("loomline-library", 2);
    const db = await new Promise((resolve) => {
      req.onsuccess = () => resolve(req.result);
    });
    const tx = db.transaction(["summaries", "snapshots"]);
    const counts = await Promise.all(
      ["summaries", "snapshots"].map(
        (name) =>
          new Promise((resolve) => {
            const request = tx.objectStore(name).count();
            request.onsuccess = () => resolve(request.result);
          }),
      ),
    );
    db.close();
    return counts;
  });
  expect(counts).toEqual([23, 23]);
  await browser.close();
}
