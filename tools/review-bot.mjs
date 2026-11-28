// Run from a trusted checkout. Keep the app signing key outside project folders.
import { createServer } from "node:http";
import { randomBytes, sign } from "node:crypto";
import { access, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

const repository = "russo1337/loomline";
const repoPath = "/repos/" + repository;
const configDir = path.join(homedir(), ".config", "loomline-review");
const configFile = path.join(configDir, "app.json");
const permissions = { contents: "read", pull_requests: "write" };

async function api(endpoint, { token, method = "GET", body } = {}) {
  const response = await fetch("https://api.github.com" + endpoint, {
    method,
    redirect: "error",
    headers: {
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      ...(token ? { Authorization: "Bearer " + token } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok)
    throw Error(
      "GitHub returned HTTP " +
        response.status +
        " for " +
        endpoint.split("/app-manifests/")[0],
    );
  return response.json();
}
async function credentials() {
  try {
    return JSON.parse(await readFile(configFile, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT")
      throw Error(
        "Register the GitHub App first: node tools/review-bot.mjs setup",
      );
    throw e;
  }
}
async function installed(app) {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  const head =
    encode({ alg: "RS256", typ: "JWT" }) +
    "." +
    encode({ iss: app.id, iat: now - 60, exp: now + 480 });
  const jwt =
    head +
    "." +
    sign("RSA-SHA256", Buffer.from(head), app.pem).toString("base64url");
  const installation = await api(repoPath + "/installation", { token: jwt });
  const { token } = await api(
    "/app/installations/" + installation.id + "/access_tokens",
    {
      method: "POST",
      token: jwt,
      body: { repositories: ["loomline"], permissions },
    },
  );
  await api(repoPath, { token });
  return token;
}
async function setup() {
  try {
    await access(configFile);
    throw Error("A review app is already configured. Run the status command.");
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const state = randomBytes(32).toString("hex");
  let origin,
    exchanging = false;
  const server = createServer(async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    if (req.method !== "GET" || "http://" + req.headers.host !== origin) {
      res.writeHead(403).end();
      return;
    }
    const url = new URL(req.url, origin);
    if (url.pathname === "/start/" + state) {
      const manifest = {
        name: "Loomline Codex Review",
        url: "https://github.com/" + repository,
        description: "Independent reviews by Loomline’s Codex agents.",
        public: false,
        redirect_url: origin + "/registered",
        default_permissions: permissions,
        default_events: [],
      };
      res.setHeader("Content-Type", "text/html; charset=utf-8");
      res.end(
        '<!doctype html><title>Loomline review bot</title><form method="POST" action="https://github.com/settings/apps/new?state=' +
          state +
          '"><input type="hidden" name="manifest" value="' +
          JSON.stringify(manifest)
            .replaceAll("&", "&amp;")
            .replaceAll('"', "&quot;")
            .replaceAll("<", "&lt;") +
          '"><button>Register Loomline Codex Review on GitHub</button></form><script>document.forms[0].submit()</script>',
      );
      return;
    }
    if (
      url.pathname !== "/registered" ||
      url.searchParams.get("state") !== state ||
      !url.searchParams.get("code") ||
      exchanging
    ) {
      res.writeHead(404).end();
      return;
    }
    exchanging = true;
    try {
      await mkdir(configDir, { recursive: true, mode: 0o700 });
      const app = await api(
        "/app-manifests/" +
          encodeURIComponent(url.searchParams.get("code")) +
          "/conversions",
        { method: "POST" },
      );
      if (app.owner?.login !== "russo1337" || !app.pem || !app.id || !app.slug)
        throw Error("Unexpected GitHub App registration details.");
      await writeFile(
        configFile,
        JSON.stringify({ id: app.id, slug: app.slug, pem: app.pem }),
        { flag: "wx", mode: 0o600 },
      );
      const installURL =
        "https://github.com/apps/" +
        encodeURIComponent(app.slug) +
        "/installations/new";
      res.writeHead(303, { Location: installURL }).end();
      console.log(
        "Registered " +
          app.slug +
          "[bot]. Select Only select repositories and loomline on the installation page.",
      );
    } catch (e) {
      console.error(e.message);
      res
        .writeHead(400)
        .end("Registration did not finish. Check the terminal.");
      process.exitCode = 1;
    } finally {
      clearTimeout(timeout);
      server.close();
    }
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  origin = "http://127.0.0.1:" + server.address().port;
  const timeout = setTimeout(() => {
    console.error("Registration expired. Run setup again.");
    server.close();
  }, 3600000);
  const start = origin + "/start/" + state;
  console.log("Opening GitHub App registration. The local callback is ready.");
  const opener =
    process.platform === "darwin"
      ? "open"
      : process.platform === "win32"
        ? "rundll32"
        : "xdg-open";
  const args =
    process.platform === "win32"
      ? ["url.dll,FileProtocolHandler", start]
      : [start];
  const child = spawn(opener, args, { stdio: "ignore" });
  const fallback = () =>
    console.error("Open this local setup link in your browser: " + start);
  child.on("error", fallback);
  child.on("exit", (code) => {
    if (code) fallback();
  });
}
async function main() {
  const [cmd, pr] = process.argv.slice(2);
  if (cmd === "setup") return setup();
  if (cmd !== "status" && !(cmd === "review" && /^[1-9]\d*$/.test(pr)))
    throw Error(
      "Usage: node tools/review-bot.mjs setup | status | review PR < review.json",
    );
  const app = await credentials(),
    token = await installed(app);
  if (cmd === "status") {
    console.log(app.slug + "[bot] has installation access to " + repository);
    return;
  }
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (
    !["COMMENT", "REQUEST_CHANGES", "APPROVE"].includes(body.event) ||
    !body.body?.trim() ||
    !/^[a-f0-9]{40}$/i.test(body.commit_id)
  )
    throw Error("Supply event, body and the reviewed commit_id.");
  const pull = await api(repoPath + "/pulls/" + pr, { token });
  if (pull.head.sha !== body.commit_id)
    throw Error("The PR changed. Review the current head before submitting.");
  const review = await api(repoPath + "/pulls/" + pr + "/reviews", {
    method: "POST",
    token,
    body,
  });
  console.log(review.user.login + " reviewed " + review.html_url);
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
