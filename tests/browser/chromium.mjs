// Runs ArchEnder and a headless Chromium of our own, and talks to its tabs over the DevTools WebSocket.
// Plain Node, no packages. Every browser we start gets a new temp folder and a free debug port (never 9341 or 9342),
// and we only ever connect to the browser that started with that folder.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const CHOICES = [process.env.CHROMIUM, "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"];
export const CHROMIUM = CHOICES.find((p) => p && existsSync(p)) || null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, ms, fn) => {
  const end = Date.now() + ms;
  for (;;) {
    const v = await fn();
    if (v) return v;
    if (Date.now() > end) throw new Error(`Gave up after ${ms} ms waiting for ${what}`);
    await sleep(50);
  }
};

// Kills a program and waits until it is really gone.
async function stop(child, ms = 5000) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const gone = new Promise((r) => child.once("exit", r));
  child.kill("SIGTERM");
  if (await Promise.race([gone.then(() => true), sleep(ms).then(() => false)])) return;
  child.kill("SIGKILL");
  await Promise.race([gone, sleep(ms)]);
}

// Starts the program (on a free port) and a new Chromium. extra: more settings for the program, such as a stand-in AI. Returns { base, page(width, height), close() }.
export async function start(extra = {}) {
  if (!CHROMIUM) throw new Error("No Chromium found. Set CHROMIUM to its path.");
  const env = { ...process.env, PORT: "0", NO_OPEN: "1" };
  delete env.HACKCLUB_AI_KEY; // the tests run without AI, like a person who has not connected one
  Object.assign(env, extra);
  const app = spawn(process.execPath, [join(ROOT, "archender.mjs")], { env, stdio: ["ignore", "pipe", "pipe"] });
  const home = mkdtempSync(join(tmpdir(), "archender-ui-"));
  let browser = null, base = "", appOut = "";
  const tabs = new Set();
  const close = async () => {
    for (const tab of tabs) await tab.detach().catch(() => {});
    tabs.clear();
    await stop(browser);
    await stop(app);
    await until("the temp folder to stay away", 5000, async () => { try { rmSync(home, { recursive: true, force: true }); } catch { /* still in use */ } await sleep(250); return !existsSync(home); }).catch(() => {}); // helper programs can write a last file and bring it back
  };
  try {
    app.stderr.on("data", (d) => (appOut += d));
    base = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`ArchEnder did not start in 15 s: ${appOut}`)), 15000);
      app.stdout.on("data", (d) => { appOut += d; const m = appOut.match(/http:\/\/localhost:\d+/); if (m) { clearTimeout(timer); resolve(m[0]); } });
      app.once("exit", (code) => { clearTimeout(timer); reject(new Error(`ArchEnder stopped (code ${code}): ${appOut}`)); });
    });
    browser = spawn(CHROMIUM, ["--headless=new", "--no-first-run", "--hide-scrollbars", "--remote-debugging-port=0", `--user-data-dir=${home}`, "about:blank"], { stdio: "ignore" });
    const portFile = join(home, "DevToolsActivePort");
    const port = await until("Chromium's DevToolsActivePort file", 15000, () => existsSync(portFile) && readFileSync(portFile, "utf8").split("\n")[0].trim());
    if (!/^\d+$/.test(port) || ["9341", "9342"].includes(port)) throw new Error(`Chromium gave a bad debug port: ${port}`);
    await sleep(200); // the port is written just before the browser is ready to answer
    const list = await until("Chromium's tab list", 5000, async () => {
      try { const r = await fetch(`http://127.0.0.1:${port}/json`); return r.ok && (await r.json()); } catch { return false; }
    });
    const first = list.find((t) => t.type === "page");
    if (!first) throw new Error("Chromium has no tab to test");
    // Use the one tab Chromium starts with. Chromium gives a DevTools connection only one page at a time per type of
    // page, and a second headless page opened the same way would be the same type, so the tests share this one.
    const starter = await connect(first.webSocketDebuggerUrl, first.targetId, base);
    starter.name = "about:blank";
    tabs.add(starter);

    const page = async (width, height) => {
      await starter.resize(width, height);
      starter.name = `${width}x${height}`;
      return starter;
    };
    return { base, page, close, home, port };
  } catch (e) {
    await close();
    throw e;
  }
}

// One tab. Everything it needs goes through send(method, params), which waits for DevTools' answer.
async function connect(wsUrl, targetId, base) {
  const ws = new WebSocket(wsUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error("Could not open the DevTools socket")); });
  let n = 0;
  const waiting = new Map();
  const errors = [], asked = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id) {
      const w = waiting.get(m.id);
      if (!w) return;
      waiting.delete(m.id);
      if (m.error) w.reject(new Error(`${w.method}: ${m.error.message}`)); else w.resolve(m.result ?? {});
    } else if (m.method === "Page.javascriptDialogOpening") {
      // A dialog (such as alert from an injected script) blocks the page until it is answered. Remember it and close it.
      errors.push(`${m.params.type} dialog: ${m.params.message}`);
      ws.send(JSON.stringify({ id: 0, method: "Page.handleJavaScriptDialog", params: { accept: true } }));
    } else if (m.method === "Network.requestWillBeSent") {
      asked.set(m.params.requestId, m.params.request.url);
    } else if (m.method === "Runtime.exceptionThrown") {
      const d = m.params.exceptionDetails;
      errors.push(`page exception: ${d.exception?.description || d.text}`);
    } else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
      errors.push(`console error: ${m.params.args.map((a) => a.value ?? a.description ?? "").join(" ")}`);
    } else if (m.method === "Log.entryAdded" && m.params.entry.level === "error" && !PICTURE.test(m.params.entry.url || "")) {
      // Failed loads are reported again, with their address, by Network.loadingFailed.
      if (!/^Failed to load resource/.test(m.params.entry.text)) errors.push(`${m.params.entry.source} error: ${m.params.entry.text}`);
    } else if (m.method === "Network.loadingFailed" && !m.params.canceled) {
      const url = asked.get(m.params.requestId) || "";
      if (!PICTURE.test(url)) errors.push(`failed to load: ${url || "unknown address"} (${m.params.errorText})`);
    }
  };
  ws.onclose = () => { for (const w of waiting.values()) w.reject(new Error(`${w.method}: the tab was closed`)); waiting.clear(); };
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++n;
    waiting.set(id, { resolve, reject, method });
    ws.send(JSON.stringify({ id, method, params }));
  });
  // Sends input events in order and waits until the page has handled the last one.
  const input = (...events) => Promise.all(events.map(([method, params]) => send(method, params)));
  const tab = {
    errors, // page exceptions and console errors, without pictures that could not be loaded from i.ytimg.com
    name: targetId,
    send,
    // Changes the size of the screen the tab sees (a wide computer or a phone).
    async resize(width, height) {
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 600 });
    },
    detach: async () => { ws.close(); },
    // Opens a page of the program (a hash such as "#check") and waits until its scripts have drawn it.
    async go(hash = "") {
      const url = base + "/" + hash, want = new URL(base + "/" + encodeURI(hash)).href;
      // A full reload, so a test never sees what the last one left behind.
      await send("Page.navigate", { url: "about:blank" });
      await until("a blank tab", 5000, () => tab.js("location.href === 'about:blank' && document.readyState === 'complete'"));
      await send("Page.navigate", { url });
      await until(`${url} to load`, 15000, () => tab.js(`location.href === ${JSON.stringify(want)} && document.readyState === "complete" && !!document.querySelector("nav a")`));
      await sleep(150); // let the route and its async parts (the AI check) settle
    },
    // The value of a JavaScript expression in the page. Promises are waited for; a thrown error fails the test.
    async js(expression) {
      const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true, userGesture: true });
      if (r.exceptionDetails) throw new Error(`In the page: ${r.exceptionDetails.exception?.description || r.exceptionDetails.text}\n  for: ${expression}`);
      return r.result.value;
    },
    // Waits until the expression gives a truthy value, and returns it.
    until: (expression, ms = 10000) => until(`${expression} in ${tab.name}`, ms, () => tab.js(expression)),
    // Scrolls the element to the middle of the screen and clicks it with a real mouse event there.
    async click(selector) {
      const at = await tab.js(`(() => {
        const e = document.querySelector(${JSON.stringify(selector)});
        if (!e) return null;
        e.scrollIntoView({ block: "center", inline: "center" });
        const r = e.getBoundingClientRect();
        return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
      })()`);
      if (!at) throw new Error(`Nothing to click: ${selector}`);
      if (!at.w || !at.h) throw new Error(`Nothing to click, it is not visible: ${selector}`);
      const mouse = { x: at.x, y: at.y, button: "left", clickCount: 1 };
      await input(["Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y }],
        ["Input.dispatchMouseEvent", { type: "mousePressed", ...mouse }],
        ["Input.dispatchMouseEvent", { type: "mouseReleased", ...mouse }]);
    },
    // Puts the cursor in the field, types the text with real key events (replacing what was in it), and fails if the field did not end up with it.
    async type(selector, text) {
      const focused = await tab.js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); if (!e) return false; e.scrollIntoView({ block: "center" }); e.focus(); return document.activeElement === e; })()`);
      if (!focused) throw new Error(`Nothing to type in: ${selector}`);
      await tab.js(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e.select(); e.setSelectionRange(0, e.value.length); })()`);
      await input(...[...text].map((ch) => ["Input.insertText", { text: ch }]));
      const got = await tab.js(`document.querySelector(${JSON.stringify(selector)}).value`);
      if (got !== text) throw new Error(`Typing in ${selector} gave ${JSON.stringify(got)} instead of ${JSON.stringify(text)}`);
    },
    // A real key press, such as "Enter".
    async key(name) {
      const key = KEYS[name] || { code: name, key: name };
      const common = { key: key.key, code: key.code, windowsVirtualKeyCode: key.vk, nativeVirtualKeyCode: key.vk };
      await input(["Input.dispatchKeyEvent", { type: key.text ? "keyDown" : "rawKeyDown", ...common, ...(key.text && { text: key.text }) }],
        ["Input.dispatchKeyEvent", { type: "keyUp", ...common }]);
    },
    // Gives the file input a file (or a list of files), as if the person had chosen it. The onchange handler runs as usual.
    async file(selector, path) {
      const { root } = await send("DOM.getDocument", { depth: 0 });
      const { nodeId } = await send("DOM.querySelector", { nodeId: root.nodeId, selector });
      if (!nodeId) throw new Error(`No file input: ${selector}`);
      await send("DOM.setFileInputFiles", { nodeId, files: [].concat(path) });
    },
    // Saves a PNG of what the tab shows now, or of the whole page when full is true.
    async shot(path, full = false) {
      let clip;
      if (full) {
        const { width, height } = await tab.js(`({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight })`);
        clip = { x: 0, y: 0, width, height, scale: 1 };
      }
      const png = await send("Page.captureScreenshot", { format: "png", ...(clip && { captureBeyondViewport: true, clip }) });
      writeFileSync(path, Buffer.from(png.data, "base64"));
    },
  };
  await send("Page.enable");
  await send("DOM.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Network.enable");
  return tab;
}

const KEYS = {
  Enter: { key: "Enter", code: "Enter", vk: 13, text: "\r" },
  Space: { key: " ", code: "Space", vk: 32, text: " " },
  Left: { key: "ArrowLeft", code: "ArrowLeft", vk: 37 }, Right: { key: "ArrowRight", code: "ArrowRight", vk: 39 },
  ...Object.fromEntries(["j", "k", "l"].map((k) => [k, { key: k, code: `Key${k.toUpperCase()}`, vk: k.toUpperCase().charCodeAt(0), text: k }])), ...Object.fromEntries(["1", "2", "3"].map((k) => [k, { key: k, code: `Digit${k}`, vk: k.charCodeAt(0), text: k }])),
  Tab: { key: "Tab", code: "Tab", vk: 9 },
  Escape: { key: "Escape", code: "Escape", vk: 27 },
};

// Pictures come from YouTube's image server (and its fallback names). When this computer is offline they fail to load, which is not a bug in the page.
const PICTURE = /^https?:\/\/i\.ytimg\.com\//;
