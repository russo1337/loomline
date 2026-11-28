# Loomline

Loomline is an offline desktop planner for macOS, Windows, and Linux. Work in a task outline and timeline, follow task dependencies, trace resource overloads, and capture schedule baselines. A project lives in one portable JSON document with the extension `.loomline`.

## Run locally

Use Node.js 24 LTS and npm. From the repository root, run `npm ci` followed by `npm start`. The first installation needs network access for the desktop runtime. Once installed, planning works offline. Use `npm run dev` for a browser preview with file downloads and browser-local recovery.

## Plan an opening

Projects opens on launch and lists the files you recently opened or saved, newest first. Select a row to reopen the file, or select *Harbor House opening* to explore the example. Choose **Projects** in the sidebar to return to the list while keeping your edits. Removing a recent entry only clears it from the list. The browser preview reopens locally stored copies. Use **File → New Project** to start with an empty document. Give the project a name, choose working days, and add closure dates in **Project settings**.

1. In **Schedule**, choose **Add task**, type a name, and press Enter to finish editing. With a task name focused, press Enter to insert a sibling, F2 to rename, or Alt+Right/Left to indent or outdent. Arrow keys move through visible tasks.
2. Select a row and open the task inspector beside the scale control. Edit the earliest start, duration, progress, notes, cost, and custom fields. A duration of zero creates a milestone. Groups summarize their children.
3. In **Links**, select a predecessor, relationship, and working-day lag. Drag a timeline bar to preview the effect of changing its earliest start. The inspector explains the date constraint. Use Undo to revert the whole move.
4. In **Workload**, add a person and enter their hourly rate and capacity. Set their assignment percentage in the task inspector’s **People** tab. Expand a person to review overloaded dates and jump to contributing assignments.
5. Choose **Capture baseline** beneath the chart before changing a plan. Select that baseline later to see its date markers alongside the current bars. Enable **Critical path** to highlight tasks with zero scheduling float.

**Dependencies** opens the project network. Select a node to inspect its task. **Reports** provides the schedule and costs, CSV, HTML, all-day calendar events, a PNG chart, and printing through the system dialog. Use the system PDF destination to save a printable report.

Right-click a task, timeline bar, person, assignment, dependency, report row, or recent project to see actions for that item. With the item focused, press **Shift+F10** or the **Menu** key to open the same menu. Use the arrow keys and Enter to choose an action, or Escape to dismiss.

## Documents and recovery

**File → Save** writes the current project. **Save As** creates a separate copy. The format stores stable IDs, dependency relationships, assignments, work calendars, baseline dates, and task properties. Dates use calendar-day precision. Costs use the project currency; planned labor cost equals working days × hours per day × assignment fraction × hourly rate. Group totals include their child costs.

Desktop saves replace the destination using a temporary file in the same directory. Unsaved edits are also recorded in the local application profile. Reopening the app restores the recovery document after an interruption. Save the recovered project to keep those changes. An invalid document or an unsupported format version produces an error and leaves the open project available.

## Development and verification

The React renderer owns the document editing history. A TypeScript worker calculates schedules from project data. Electron handles native menus, file dialogs, printing, and durable local writes through a sandboxed preload bridge.

Run `npm test` for scheduling, format validation, and file-storage checks. Run `npm run build && npm run test:desktop` for the native desktop workflow in an isolated temporary profile. Run `npm run make` on the target operating system to create packages in `out/make`. The desktop workflow builds and tests on macOS, Ubuntu, and Windows.

The project mark, sample plan, interface, scheduling implementation, and guide were created for Loomline. Third-party packages and their versions are recorded in the npm lockfile. Packaged third-party software retains its own notices.
