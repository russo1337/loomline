const { app, BrowserWindow, dialog, ipcMain, Menu } = require("electron");
const fs = require("node:fs/promises");
const path = require("node:path");
const { atomicWrite } = require("./storage.cjs");
if (require("electron-squirrel-startup")) app.quit();
let quitting = false,
  rendererReady = false;
let win,
  file = null,
  dirty = false,
  pendingFile = process.argv.find((x) => x.endsWith(".loomline")),
  allowClose = false;
let writes = Promise.resolve();
const queued = (fn) => {
  const result = writes.then(fn);
  writes = result.catch(() => {});
  return result;
};
const recovery = () => path.join(app.getPath("userData"), "recovery.json");
const filters = [{ name: "Loomline project", extensions: ["loomline"] }];
const action = (id) => win?.webContents.send("action", id);
function menu() {
  const item = (label, id, accelerator) => ({
    label,
    accelerator,
    click: () => action(id),
  });
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(process.platform === "darwin" ? [{ role: "appMenu" }] : []),
      {
        label: "File",
        submenu: [
          item("Projects", "projects", "CmdOrCtrl+Shift+O"),
          item("New Project", "new", "CmdOrCtrl+N"),
          item("Open…", "open", "CmdOrCtrl+O"),
          item("Save", "save", "CmdOrCtrl+S"),
          item("Save As…", "saveAs", "CmdOrCtrl+Shift+S"),
          { type: "separator" },
          item("Print Report…", "print", "CmdOrCtrl+P"),
          { role: "close" },
        ],
      },
      {
        label: "Edit",
        submenu: [
          item("Undo Project Edit", "undo", "CmdOrCtrl+Z"),
          item("Redo Project Edit", "redo", "CmdOrCtrl+Shift+Z"),
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
      { role: "viewMenu" },
      { role: "windowMenu" },
    ]),
  );
}
app.on("open-file", (event, name) => {
  event.preventDefault();
  pendingFile = name;
  if (win) action("external");
});
async function launch() {
  win = new BrowserWindow({
    width: 1440,
    height: 900,
    icon: path.join(__dirname, "../assets/loomline.png"),
    minWidth: 820,
    minHeight: 590,
    backgroundColor: "#0a141e",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  });
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.webContents.on("context-menu", (_event, { isEditable, editFlags }) => {
    if (!isEditable) return;
    Menu.buildFromTemplate([
      { role: "cut", enabled: editFlags.canCut },
      { role: "copy", enabled: editFlags.canCopy },
      { role: "paste", enabled: editFlags.canPaste },
      { type: "separator" },
      { role: "selectAll", enabled: editFlags.canSelectAll },
    ]).popup({ window: win });
  });
  win.webContents.on("will-navigate", (e) => e.preventDefault());
  win.on("close", (e) => {
    if (allowClose || !rendererReady) return;
    e.preventDefault();
    action("close");
  });
  win.on("closed", () => {
    win = null;
    allowClose = false;
    rendererReady = false;
    file = null;
    dirty = false;
  });
  menu();
  await win.loadFile(path.join(__dirname, "../dist/index.html"));
}
let writesPending = 0;
function handle(name, fn) {
  ipcMain.handle(name, async (event, ...args) => {
    if (event.sender !== win?.webContents) throw Error("Unknown window");
    return fn(...args);
  });
}
handle("ready", () => {
  rendererReady = true;
});
handle("close", async () => {
  await writes;
  if (
    dirty &&
    dialog.showMessageBoxSync(win, {
      type: "question",
      buttons: ["Keep editing", "Close and keep recovery"],
      message:
        "Close this project and keep its unsaved changes for next launch?",
      cancelId: 0,
    }) !== 1
  ) {
    quitting = false;
    return;
  }
  allowClose = true;
  setImmediate(() => {
    if (quitting) app.quit();
    else win?.close();
  });
});
handle("read", async (external) => {
  let name;
  if (external) {
    name = pendingFile;
    pendingFile = null;
  } else {
    const d = await dialog.showOpenDialog(win, {
      filters,
      properties: ["openFile"],
    });
    name = d.filePaths[0];
  }
  if (!name) return null;
  const text = await fs.readFile(name, "utf8");
  candidate = name;
  return { text, name: path.basename(name) };
});
let candidate = null;
const recentFile = () =>
  path.join(app.getPath("userData"), "recent-projects.json");
async function recentProjects() {
  try {
    return JSON.parse(await fs.readFile(recentFile(), "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}
handle("recents", recentProjects);
handle("remember", async (name) => {
  if (!file) return;
  const location = file;
  await queued(async () => {
    const entries = await recentProjects();
    const entry = { key: location, name, location, opened: Date.now() };
    await atomicWrite(
      recentFile(),
      JSON.stringify(
        [entry, ...entries.filter((e) => e.key !== location)].slice(0, 24),
      ),
    );
  });
});
handle("readRecent", async (key) => {
  const entry = (await recentProjects()).find((e) => e.key === key);
  if (!entry) throw Error("This project is no longer in Recents.");
  try {
    const text = await fs.readFile(entry.location, "utf8");
    candidate = entry.location;
    return { text, name: path.basename(candidate) };
  } catch (error) {
    if (error.code === "ENOENT")
      throw Error(
        "This file has moved or was deleted. Use Open file to locate it.",
      );
    throw error;
  }
});
handle("forget", (key) =>
  queued(async () => {
    const entries = await recentProjects();
    await atomicWrite(
      recentFile(),
      JSON.stringify(entries.filter((e) => e.key !== key)),
    );
  }),
);
handle("adopt", async (opened) => {
  file = opened ? candidate : null;
  candidate = null;
  await queued(() => fs.rm(recovery(), { force: true }));
  dirty = false;
});
handle("save", async (text, as, name) => {
  let target = file;
  if (as || !target) {
    const d = await dialog.showSaveDialog(win, {
      filters,
      defaultPath:
        (name || "Untitled").replace(/[^a-z0-9 _-]/gi, "_") + ".loomline",
    });
    if (d.canceled) return false;
    target = d.filePath;
  }
  await queued(async () => {
    await atomicWrite(target, text);
    file = target;
  });
  return true;
});
handle("draft", async (text) => {
  dirty = text !== null;
  win.setDocumentEdited(dirty);
  writesPending++;
  try {
    await queued(() =>
      text === null
        ? fs.rm(recovery(), { force: true })
        : atomicWrite(recovery(), JSON.stringify({ file, text })),
    );
  } finally {
    writesPending--;
  }
});
handle("recover", async () => {
  try {
    const d = JSON.parse(await fs.readFile(recovery(), "utf8"));
    candidate = d.file;
    return d.text;
  } catch (e) {
    if (e.code === "ENOENT") return null;
    throw e;
  }
});
handle("resume", () => {
  file = candidate;
  candidate = null;
  dirty = true;
});
handle("print", () => win.webContents.print({ printBackground: true }));
app.on("before-quit", () => {
  quitting = true;
});
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on("second-instance", (_, args) => {
    const name = args.find((x) => x.endsWith(".loomline"));
    if (name) pendingFile = name;
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
      if (name) action("external");
    } else if (app.isReady()) launch();
  });
  app.whenReady().then(launch);
}
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
app.on("activate", () => {
  if (!win) launch();
});
