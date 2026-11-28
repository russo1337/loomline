import type { Project } from "./model";
export type Recent = {
  key: string;
  name: string;
  location: string;
  opened: number;
};
interface Bridge {
  recents: () => Promise<Recent[]>;
  remember: (name: string) => Promise<void>;
  forget: (key: string) => Promise<void>;
  readRecent: (key: string) => Promise<{ text: string; name: string }>;

  ready: () => Promise<void>;
  close: () => Promise<void>;
  read: (external: boolean) => Promise<{ text: string; name: string } | null>;
  adopt: (opened: boolean) => Promise<void>;
  save: (text: string, as: boolean, name: string) => Promise<boolean>;
  draft: (text: string | null) => Promise<void>;
  recover: () => Promise<string | null>;
  resume: () => Promise<void>;
  print: () => void;
  onAction: (fn: (name: string) => void) => () => void;
}
declare global {
  interface Window {
    loom?: Bridge;
  }
}
export const desktop = window.loom;
export function download(text: string, name: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export async function browse() {
  if (desktop) return desktop.read(false);
  return new Promise<{ text: string; name: string } | null>(
    (resolve, reject) => {
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".loomline,.json";
      input.oncancel = () => resolve(null);
      input.onchange = async () => {
        try {
          const f = input.files?.[0];
          resolve(f ? { text: await f.text(), name: f.name } : null);
        } catch (e) {
          reject(e);
        }
      };
      input.click();
    },
  );
}
export const serialize = (p: Project) => JSON.stringify(p, null, 2) + "\n";
export async function draft(
  text: string | null,
  filename: string | null = null,
) {
  if (desktop) await desktop.draft(text);
  else if (text === null) localStorage.removeItem("loomline.recovery");
  else
    localStorage.setItem(
      "loomline.recovery",
      JSON.stringify({
        kind: "browser-draft",
        filename,
        project: JSON.parse(text),
      }),
    );
}
