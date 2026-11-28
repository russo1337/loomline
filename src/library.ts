import { desktop, type Recent } from "./io";
import type { Project } from "./model";

const limit = 24;
const summaries = "summaries";
const snapshots = "snapshots";
const copyKey = (id: string, filename: string) =>
  JSON.stringify([id, filename]);

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("loomline-library", 2);
    request.onupgradeneeded = (event) => {
      const db = request.result;
      const metadata = db.createObjectStore(summaries, { keyPath: "key" });
      const documents = db.createObjectStore(snapshots);
      if (event.oldVersion === 0) return;

      // Migrate only the newest copies, one document at a time. IndexedDB
      // commits the new stores and removal of the old store together.
      const legacy = request.transaction!.objectStore("projects");
      const cursor = legacy
        .createIndex("byOpened", "opened")
        .openCursor(null, "prev");
      let copied = 0;
      cursor.onsuccess = () => {
        const row = cursor.result;
        if (row) {
          const { key: id, name, location, opened, text } = row.value;
          const key = copyKey(id, location);
          metadata.put({ key, name, location, opened });
          documents.put(text, key);
          if (++copied < limit) {
            row.continue();
            return;
          }
        }
        db.deleteObjectStore("projects");
      };
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
}

async function access<T>(
  stores: string[],
  mode: IDBTransactionMode,
  perform: (tx: IDBTransaction) => () => T,
): Promise<T> {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      const result = perform(tx);
      tx.oncomplete = () => resolve(result());
      tx.onabort = () =>
        reject(tx.error ?? Error("Could not update the project library."));
    });
  } finally {
    db.close();
  }
}

export async function listRecent(): Promise<Recent[]> {
  if (desktop) return desktop.recents();
  const entries: Recent[] = await access([summaries], "readonly", (tx) => {
    const request = tx.objectStore(summaries).getAll();
    return () => request.result;
  });
  return entries.sort((a, b) => b.opened - a.opened);
}
export async function rememberProject(
  p: Project,
  filename: string,
  text: string,
) {
  if (desktop) return desktop.remember(p.name);
  const key = copyKey(p.id, filename);
  await access([summaries, snapshots], "readwrite", (tx) => {
    const metadata = tx.objectStore(summaries),
      documents = tx.objectStore(snapshots);
    const request = metadata.getAll();
    request.onsuccess = () => {
      const entries: Recent[] = request.result;
      entries.sort((a, b) => b.opened - a.opened);
      const opened = Math.max(Date.now(), (entries[0]?.opened ?? 0) + 1);
      metadata.put({ key, name: p.name, location: filename, opened });
      documents.put(text, key);
      for (const old of entries
        .filter((entry) => entry.key !== key)
        .slice(limit - 1)) {
        metadata.delete(old.key);
        documents.delete(old.key);
      }
    };
    return () => undefined;
  });
}
export async function readRecent(key: string) {
  if (desktop) return desktop.readRecent(key);
  const { entry, text } = await access(
    [summaries, snapshots],
    "readonly",
    (tx) => {
      const metadata = tx.objectStore(summaries).get(key);
      const document = tx.objectStore(snapshots).get(key);
      return () => ({
        entry: metadata.result as Recent | undefined,
        text: document.result as string | undefined,
      });
    },
  );
  if (!entry || text === undefined)
    throw Error("This browser copy is no longer available.");
  return { text, name: entry.location };
}
export async function forgetRecent(key: string) {
  if (desktop) return desktop.forget(key);
  await access([summaries, snapshots], "readwrite", (tx) => {
    tx.objectStore(summaries).delete(key);
    tx.objectStore(snapshots).delete(key);
    return () => undefined;
  });
}
