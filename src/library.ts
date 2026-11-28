import { desktop, type Recent } from "./io";
import type { Project } from "./model";

type BrowserEntry = Recent & { text: string };
function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("loomline-library", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore("projects", { keyPath: "key" });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
async function access<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("projects", mode);
      const request = operation(tx.objectStore("projects"));
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () =>
        reject(tx.error ?? Error("Could not update the project library."));
    });
  } finally {
    db.close();
  }
}
export async function listRecent(): Promise<Recent[]> {
  if (desktop) return desktop.recents();
  const entries: BrowserEntry[] = await access("readonly", (s) => s.getAll());
  return entries
    .sort((a, b) => b.opened - a.opened)
    .map(({ text, ...entry }) => entry);
}
export async function rememberProject(p: Project, name: string, text: string) {
  if (desktop) return desktop.remember(p.name);
  await access("readwrite", (s) =>
    s.put({
      key: p.id,
      name: p.name,
      location: name,
      opened: Date.now(),
      text,
    }),
  );
}
export async function readRecent(key: string) {
  if (desktop) return desktop.readRecent(key);
  const item: BrowserEntry | undefined = await access("readonly", (s) =>
    s.get(key),
  );
  if (!item) throw Error("This browser copy is no longer available.");
  return { text: item.text, name: item.location };
}
export async function forgetRecent(key: string) {
  if (desktop) return desktop.forget(key);
  await access("readwrite", (s) => s.delete(key));
}
