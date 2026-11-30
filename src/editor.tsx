import { useMenu } from "./contextMenu";
import { useState } from "react";
import {
  groupForChildren,
  descendants,
  type Project,
  type Task,
  type Relation,
} from "./model";
import type { Schedule } from "./schedule";
import { Icon } from "./icons";
// Return false when a queued edit has nothing to change.
export type Edit = (fn: (p: Project) => void | false) => void;
export function Field({
  label,
  value,
  change,
  type = "text",
  min,
  max,
}: {
  label: string;
  value: string | number;
  change: (s: string) => void;
  type?: string;
  min?: number;
  max?: number;
}) {
  return (
    <label className="field">
      {label}
      <input
        key={String(value)}
        type={type}
        step={type === "number" ? "any" : undefined}
        min={min}
        max={max}
        defaultValue={value}
        onBlur={(e) => {
          if (String(value) !== e.target.value && e.target.reportValidity())
            change(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
      />
    </label>
  );
}
export function Inspector({
  p,
  t,
  s,
  edit,
  close,
  remove,
  tab,
  setTab,
}: {
  p: Project;
  t: Task;
  s: Schedule;
  edit: Edit;
  close: () => void;
  remove: () => void;
  tab: string;
  setTab: (tab: string) => void;
}) {
  const menu = useMenu();
  const [pred, setPred] = useState(""),
    [relation, setRelation] = useState<Relation>("FS"),
    [lag, setLag] = useState(0);
  const change = (fn: (task: Task) => void) =>
    edit((q) => fn(q.tasks.find((x) => x.id === t.id)!));
  const unlink = (index: number) =>
    change((t) => {
      t.links.splice(index, 1);
    });
  const parents = new Set(p.tasks.map((x) => x.parent)),
    group = parents.has(t.id),
    kids = descendants(p, t.id);
  return (
    <aside className="inspector">
      <div className="spread">
        <small>TASK INSPECTOR</small>
        <button className="icon" aria-label="Close inspector" onClick={close}>
          <Icon name="close" />
        </button>
      </div>
      <h2>{t.name}</h2>
      <div className="tabs">
        {["Details", "Links", "People"].map((x) => (
          <button
            key={x}
            className={tab === x ? "active" : ""}
            onClick={() => setTab(x)}
          >
            {x}
          </button>
        ))}
      </div>
      {tab === "Details" && (
        <>
          <Field
            label="Task name"
            value={t.name}
            change={(v) =>
              change((t) => {
                t.name = v || "Untitled task";
              })
            }
          />
          <label className="field">
            Group
            <select
              value={t.parent ?? ""}
              onChange={(e) => {
                const parent = e.target.value;
                edit((q) => {
                  q.tasks.find((x) => x.id === t.id)!.parent = parent
                    ? groupForChildren(q, parent)
                    : null;
                });
              }}
            >
              <option value="">Project root</option>
              {p.tasks
                .filter((x) => !kids.has(x.id))
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
          </label>
          {!group && (
            <>
              <Field
                label="Earliest start"
                type="date"
                value={t.start}
                change={(v) =>
                  change((t) => {
                    t.start = v;
                  })
                }
              />
              <Field
                label="Working days · 0 for milestone"
                type="number"
                min={0}
                value={t.days}
                change={(v) =>
                  change((t) => {
                    t.days = Number(v);
                  })
                }
              />
              <Field
                label="Complete (%)"
                type="number"
                min={0}
                max={100}
                value={t.progress}
                change={(v) =>
                  change((t) => {
                    t.progress = Number(v);
                  })
                }
              />
            </>
          )}
          <div className="reason">
            <Icon name="clock" />
            <span>{s[t.id].reason}</span>
          </div>
          <Field
            label={"Fixed cost (" + p.currency + ")"}
            type="number"
            min={0}
            value={t.fixedCost}
            change={(v) =>
              change((t) => {
                t.fixedCost = Number(v);
              })
            }
          />
          <label className="field">
            Notes
            <textarea
              key={t.notes}
              defaultValue={t.notes}
              onBlur={(e) => {
                if (e.target.value !== t.notes)
                  change((t) => {
                    t.notes = e.target.value;
                  });
              }}
            />
          </label>
          <details>
            <summary>Custom fields</summary>
            {Object.entries(t.fields).map(([k, v]) => (
              <Field
                key={k}
                label={k}
                value={v}
                change={(v) =>
                  change((t) => {
                    t.fields[k] = v;
                  })
                }
              />
            ))}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget;
                const k = String(new FormData(f).get("key")).trim();
                if (k && !Object.hasOwn(t.fields, k))
                  change((t) => {
                    Object.defineProperty(t.fields, k, {
                      value: "",
                      enumerable: true,
                      writable: true,
                      configurable: true,
                    });
                  });
                f.reset();
              }}
            >
              <input name="key" placeholder="Field name" required />
              <button>Add field</button>
            </form>
          </details>
          <button className="danger" onClick={remove}>
            <Icon name="trash" /> Delete task
          </button>
        </>
      )}
      {tab === "Links" &&
        (group ? (
          <p>Group dates follow their child tasks.</p>
        ) : (
          <>
            <p className="muted">
              Predecessors determine the earliest date this task can move to.
            </p>
            {t.links.map((l, i) => (
              <div
                className="lineitem"
                key={i}
                {...menu("Dependency", () => [
                  { label: "Remove dependency", run: () => unlink(i) },
                ])}
              >
                <span>
                  {p.tasks.find((x) => x.id === l.from)?.name}
                  <small>
                    {l.type} · {l.lag}d lag
                  </small>
                </span>
                <button
                  aria-label="Remove dependency"
                  onClick={() => unlink(i)}
                >
                  ×
                </button>
              </div>
            ))}
            <label className="field">
              Predecessor
              <select value={pred} onChange={(e) => setPred(e.target.value)}>
                <option value="">Choose task</option>
                {p.tasks
                  .filter(
                    (x) =>
                      x.id !== t.id &&
                      !parents.has(x.id) &&
                      !t.links.some((l) => l.from === x.id),
                  )
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
              </select>
            </label>
            <label className="field">
              Relationship
              <select
                value={relation}
                onChange={(e) => setRelation(e.target.value as Relation)}
              >
                {Object.entries({
                  FS: "Finish to start",
                  SS: "Start to start",
                  FF: "Finish to finish",
                  SF: "Start to finish",
                }).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="field">
              Lag (working days)
              <input
                type="number"
                value={lag}
                onChange={(e) => setLag(Number(e.target.value))}
              />
            </label>
            <button
              disabled={!pred}
              onClick={() => {
                change((t) => {
                  t.links.push({ from: pred, type: relation, lag });
                });
                setPred("");
              }}
            >
              Add dependency
            </button>
          </>
        ))}
      {tab === "People" &&
        (group ? (
          <p>Assign people to individual tasks in this group.</p>
        ) : (
          <>
            {p.resources.map((r) => (
              <Field
                key={r.id}
                label={r.name + " (%)"}
                type="number"
                min={0}
                value={
                  t.assignments.find((a) => a.resource === r.id)?.percent ?? 0
                }
                change={(v) =>
                  change((t) => {
                    t.assignments = t.assignments.filter(
                      (a) => a.resource !== r.id,
                    );
                    if (Number(v) > 0)
                      t.assignments.push({
                        resource: r.id,
                        percent: Number(v),
                      });
                  })
                }
              />
            ))}
            {!p.resources.length && (
              <p>Add people in Workload to assign them here.</p>
            )}
          </>
        ))}
    </aside>
  );
}
