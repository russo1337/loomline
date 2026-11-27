import { day, ordered, type Project } from "./model";
import type { Schedule } from "./schedule";
export async function exportChart(p: Project, s: Schedule) {
  const rows = ordered(p);
  if (!rows.length) throw Error("Add tasks before exporting a chart.");
  const dates = Object.values(s);
  const first = dates.reduce((n, r) => Math.min(n, day(r.start)), Infinity),
    last = dates.reduce((n, r) => Math.max(n, day(r.finish)), -Infinity);
  const pageSize = 100;
  // Export long plans in numbered pages so each image stays readable.
  for (let offset = 0; offset < rows.length; offset += pageSize) {
    const slice = rows.slice(offset, offset + pageSize);
    const c = document.createElement("canvas");
    c.width = 1600;
    c.height = 104 + slice.length * 36;
    const ctx = c.getContext("2d");
    if (!ctx) throw Error("Image rendering is unavailable.");
    const labelWidth = 370,
      plot = 1190,
      scale = plot / (last - first + 1);
    ctx.fillStyle = "#fafbf8";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#243c30";
    ctx.font = "600 30px system-ui";
    ctx.fillText(p.name, 24, 39);
    ctx.font = "15px system-ui";
    ctx.fillText(
      "Schedule  ·  " +
        dates.reduce((a, b) => (a.start < b.start ? a : b)).start +
        "  –  " +
        dates.reduce((a, b) => (a.finish > b.finish ? a : b)).finish,
      24,
      68,
    );
    const parents = new Set(rows.map((t) => t.parent));
    slice.forEach((t, i) => {
      const y = 89 + i * 36,
        r = s[t.id];
      ctx.fillStyle = i % 2 ? "#f2f5ef" : "#ffffff";
      ctx.fillRect(0, y, c.width, 36);
      ctx.fillStyle = "#273a2f";
      ctx.font = (parents.has(t.id) ? "600 " : "") + "15px system-ui";
      ctx.fillText(t.name, t.parent ? 42 : 24, y + 24, labelWidth - 55);
      const x = labelWidth + (day(r.start) - first) * scale,
        w = Math.max(4, (day(r.finish) - day(r.start) + 1) * scale);
      ctx.fillStyle = parents.has(t.id)
        ? "#344f3e"
        : r.progress === 100
          ? "#638970"
          : r.progress
            ? "#9fbd90"
            : "#afc5c9";
      if (!t.days && !parents.has(t.id)) {
        ctx.save();
        ctx.translate(x + 4, y + 18);
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-5, -5, 10, 10);
        ctx.restore();
      } else ctx.fillRect(x, y + 12, w, parents.has(t.id) ? 6 : 12);
    });
    const blob = await new Promise<Blob>((resolve, reject) =>
      c.toBlob((b) =>
        b ? resolve(b) : reject(Error("Could not render chart.")),
      ),
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download =
      p.name +
      (rows.length > pageSize ? " - " + (1 + offset / pageSize) : "") +
      ".png";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
