const fs = require("node:fs/promises");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
async function atomicWrite(file, text) {
  const temp = path.join(
    path.dirname(file),
    ".loomline-" + randomUUID() + ".tmp",
  );
  let handle;
  try {
    handle = await fs.open(temp, "wx", 0o600);
    await handle.writeFile(text, "utf8");
    await handle.sync();
    await handle.close();
    handle = null;
    await fs.rename(temp, file);
  } finally {
    if (handle) await handle.close();
    await fs.rm(temp, { force: true });
  }
}
module.exports = { atomicWrite };
