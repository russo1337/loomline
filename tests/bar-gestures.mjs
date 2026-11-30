import { expect } from "@playwright/test";
import { writeFile } from "node:fs/promises";

export async function checkBarGestures(app, page, file, sample) {
  const project = structuredClone(sample);
  const leaf = project.tasks.find((t) => t.days > 0 && t.parent);
  const task = {
    ...leaf,
    id: "first",
    name: "Review",
    parent: null,
    days: 1,
    progress: 100,
    start: "2027-01-08",
    links: [],
  };
  project.tasks = [
    task,
    {
      ...task,
      id: "next",
      name: "Publish",
      progress: 0,
      links: [{ from: task.id, type: "FS", lag: 0 }],
    },
  ];
  project.baselines = [];
  project.calendar.holidays = ["2027-01-11"];
  await writeFile(file, JSON.stringify(project));
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, file);
  await page.evaluate(() => {
    window.confirm = () => true;
  });
  await page.getByTitle("Open project", { exact: true }).click();
  await page.getByLabel("Timeline scale").selectOption("16");
  const bar = page.getByRole("button", { name: /^Review, / });
  const successor = page.getByRole("button", { name: /^Publish, / });
  const duration = page.getByRole("slider", { name: "Duration of Review" });
  const completion = page.getByRole("slider", { name: "Completion of Review" });
  const undo = page.getByRole("button", { name: "Undo", exact: true });
  const begin = async (control, dx) => {
    const box = await control.boundingBox();
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y, { steps: 4 });
  };
  await bar.click();
  await begin(duration, 64);
  await expect(duration).toHaveAttribute("aria-valuenow", "2");
  await expect(successor).toHaveAttribute("aria-label", /2027-01-13/);
  await page.mouse.up();
  await undo.click();
  await expect(bar).toHaveAttribute("aria-label", /2027-01-08 to 2027-01-08/);
  await expect(successor).toHaveAttribute("aria-label", /2027-01-12/);

  const width = (await bar.boundingBox()).width;
  await begin(completion, -width / 2);
  await expect(completion).toHaveAttribute("aria-valuenow", "50");
  await expect(bar).toHaveAttribute("aria-label", /2027-01-08 to 2027-01-08/);
  await page.mouse.up();
  await expect(undo).toBeEnabled();
  await begin(completion, -width);
  await expect(completion).toHaveAttribute("aria-valuenow", "0");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(completion).toHaveAttribute("aria-valuenow", "50");
  await undo.click();
  await expect(completion).toHaveAttribute("aria-valuenow", "100");
  await expect(undo).toBeDisabled();

  await begin(bar, 64);
  await page.mouse.up();
  await expect(bar).toHaveAttribute("aria-label", /2027-01-12 to 2027-01-12/);
  await expect(duration).toHaveAttribute("aria-valuenow", "1");
  await expect(completion).toHaveAttribute("aria-valuenow", "100");
  await undo.click();
  await expect(undo).toBeDisabled();

  // Dispatch in one turn so both presses see the same rendered slider value.
  const pressTogether = (slider, keys) =>
    slider.evaluate((el, keys) => {
      for (const key of keys)
        el.dispatchEvent(
          new KeyboardEvent("keydown", {
            key,
            bubbles: true,
            cancelable: true,
          }),
        );
    }, keys);
  for (const [slider, away, atLimit, values] of [
    [completion, "ArrowLeft", "ArrowRight", ["98", "99", "100"]],
    [duration, "ArrowRight", "ArrowLeft", ["3", "2", "1"]],
  ]) {
    await pressTogether(slider, [atLimit, away, away]);
    await expect(slider).toHaveAttribute("aria-valuenow", values[0]);
    await undo.click();
    await expect(slider).toHaveAttribute("aria-valuenow", values[1]);
    await undo.click();
    await expect(slider).toHaveAttribute("aria-valuenow", values[2]);
    await expect(undo).toBeDisabled();
  }
}
