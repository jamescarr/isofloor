// Headless Chrome over the DevTools pipe: starts it on a blank page, evaluates one expression and
// returns the value.
//
// Chrome is found through $CHROME, then the usual app paths and PATH names. It runs as the leader of
// its own process group, and the whole group is killed when the value is in: Chrome's helper
// processes can outlive the browser and hold its stderr pipe open, which would keep node waiting.
//
// Stdlib only (Node >= 22).

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const TIMEOUT_MS = 120_000;
const GROUP = process.platform !== "win32"; // process groups are POSIX; on Windows only Chrome itself is killed
const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"];

const CHROME_APPS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
];
const CHROME_NAMES = [
  "google-chrome",
  "google-chrome-stable",
  "chromium",
  "chromium-browser",
  "brave-browser",
  "microsoft-edge",
];

export class Failure extends Error {}

export function findChrome() {
  if (process.env.CHROME) {
    if (!fs.existsSync(process.env.CHROME)) throw new Failure(`CHROME points at ${process.env.CHROME}, which does not exist`);
    return process.env.CHROME;
  }
  for (const app of CHROME_APPS) {
    if (fs.existsSync(app)) return app;
  }
  for (const name of CHROME_NAMES) {
    for (const dir of (process.env.PATH ?? "").split(path.delimiter)) {
      if (!dir) continue;
      const candidate = path.join(dir, name);
      try {
        fs.accessSync(candidate, fs.constants.X_OK);
        return candidate;
      } catch {
        /* keep looking */
      }
    }
  }
  throw new Failure("no Chrome or Chromium found; set CHROME to its executable");
}

/** Newline-free JSON messages, NUL-terminated, over the pair of pipes --remote-debugging-pipe opens. */
class Devtools {
  #nextId = 1;
  #pending = new Map();
  #buffer = "";
  #stderr = "";
  #exited = null;
  #spawnError = null;

  constructor(child) {
    this.child = child;
    this.deadline = new Promise((resolve) => {
      this.timer = setTimeout(() => resolve({ error: "timeout" }), TIMEOUT_MS);
    });

    child.stdio[3].on("error", () => {
      /* Chrome is gone; the exit handler reports it */
    });
    child.stdio[4].setEncoding("utf8");
    child.stdio[4].on("data", (chunk) => {
      this.#buffer += chunk;
      let end;
      while ((end = this.#buffer.indexOf("\0")) !== -1) {
        const raw = this.#buffer.slice(0, end);
        this.#buffer = this.#buffer.slice(end + 1);
        if (raw) this.#dispatch(raw);
      }
    });

    child.stdio[2].setEncoding("utf8");
    child.stdio[2].on("data", (chunk) => {
      for (const line of chunk.split("\n")) {
        if (line.trim()) this.#stderr = line.trim();
      }
    });

    const gone = () => {
      for (const resolve of this.#pending.values()) resolve({ error: "exited" });
      this.#pending.clear();
    };
    child.on("exit", (code) => {
      this.#exited = code ?? "a signal";
      gone();
    });
    child.on("error", (err) => {
      this.#spawnError = err.message;
      gone();
    });
  }

  #dispatch(raw) {
    let message;
    try {
      message = JSON.parse(raw);
    } catch {
      return;
    }
    if (message.id !== undefined) {
      const resolve = this.#pending.get(message.id);
      if (!resolve) return;
      this.#pending.delete(message.id);
      resolve(message);
    }
  }

  #goneMessage() {
    if (this.#spawnError) return `could not run chrome: ${this.#spawnError}`;
    return `chrome exited with code ${this.#exited}${this.#stderr ? `: ${this.#stderr}` : ""}`;
  }

  /** Sends a command and returns its result; throws a Failure for a protocol error, an exit or the timeout. */
  async call(method, params = {}, sessionId) {
    if (this.#exited !== null || this.#spawnError) throw new Failure(this.#goneMessage());
    const id = this.#nextId++;
    const reply = new Promise((resolve) => this.#pending.set(id, resolve));
    this.child.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) }) + "\0");
    const message = await Promise.race([reply, this.deadline]);
    if (message.error === "timeout") throw new Failure(`timed out after ${TIMEOUT_MS / 1000} s`);
    if (message.error === "exited") throw new Failure(this.#goneMessage());
    if (message.error) throw new Failure(`${method} failed: ${message.error.message ?? JSON.stringify(message.error)}`);
    return message.result;
  }

  /** Kills Chrome and every helper it started, and lets go of the pipes. */
  stop() {
    clearTimeout(this.timer);
    try {
      if (GROUP) process.kill(-this.child.pid, "SIGKILL");
      else this.child.kill();
    } catch {
      /* already gone */
    }
    for (const stream of this.child.stdio) stream?.destroy();
  }
}

const describe = (details) => details.exception?.description ?? details.exception?.value ?? details.text;

function removeProfile(dir) {
  try {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
  } catch {
    /* Chrome may still be flushing its profile; a stray temp dir is not worth failing over */
  }
}

/** Starts headless Chrome, evaluates `expression` on a blank page (promises awaited) and returns its value. */
export async function evaluateInChrome(chrome, expression) {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "state-machine-3d-"));
  const args = [
    "--headless=new",
    "--remote-debugging-pipe",
    "--disable-gpu",
    "--force-device-scale-factor=1",
    "--no-first-run",
    "--no-default-browser-check",
    `--user-data-dir=${profile}`,
    "about:blank",
  ];
  if (process.getuid?.() === 0) args.splice(1, 0, "--no-sandbox"); // Chrome refuses to start as root otherwise (containers)
  const devtools = new Devtools(spawn(chrome, args, { detached: GROUP, stdio: ["ignore", "ignore", "pipe", "pipe", "pipe"] }));
  // Chrome is outside the terminal's process group, so a Ctrl-C would not reach it: pass it on.
  const forward = (signal) => {
    devtools.stop();
    removeProfile(profile);
    process.kill(process.pid, signal);
  };
  for (const signal of SIGNALS) process.once(signal, forward);
  try {
    const { targetId } = await devtools.call("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await devtools.call("Target.attachToTarget", { targetId, flatten: true });
    const result = await devtools.call("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, sessionId);
    if (result.exceptionDetails) throw new Failure(`chrome could not draw the sheet: ${describe(result.exceptionDetails)}`);
    return result.result?.value;
  } finally {
    for (const signal of SIGNALS) process.removeListener(signal, forward);
    devtools.stop();
    removeProfile(profile);
  }
}
