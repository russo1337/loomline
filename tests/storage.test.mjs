import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { atomicWrite } from "../desktop/storage.cjs";
test("failed write preserves last file and removes temporary data", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "loomline-storage-"));
  try {
    const file = path.join(dir, "test.loomline");
    await atomicWrite(file, "previous");
    await assert.rejects(atomicWrite(file, {}));
    assert.equal(await fs.readFile(file, "utf8"), "previous");
    assert.deepEqual(await fs.readdir(dir), ["test.loomline"]);
    await atomicWrite(file, "next");
    assert.equal(await fs.readFile(file, "utf8"), "next");
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});
