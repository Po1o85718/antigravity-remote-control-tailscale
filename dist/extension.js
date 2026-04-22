/**
 * Antigravity Remote Control — Modified Build
 *
 * Original extension by hasugoii (MIT License, 2025)
 * https://open-vsx.org/extension/hasugoii/antigravity-remote-control
 *
 * Modifications by Marco McFarren (2026):
 *   - Added Tailscale tunnel mode (Tunnel.startTailscale, tunnelMode: "tailscale")
 *   - Added "tailscale" option to tunnel mode settings UI and package.json schema
 *
 * This file is a compiled bundle. See LICENSE.txt for full license terms.
 */
"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/extension.ts
var extension_exports = {};
__export(extension_exports, {
  activate: () => activate,
  deactivate: () => deactivate
});
module.exports = __toCommonJS(extension_exports);
var vscode = __toESM(require("vscode"));
var crypto = __toESM(require("crypto"));
var os2 = __toESM(require("os"));
var path3 = __toESM(require("path"));
var fs3 = __toESM(require("fs"));

// src/tunnel.ts
var import_child_process = require("child_process");
var https = __toESM(require("https"));
var http = __toESM(require("http"));
var fs = __toESM(require("fs"));
var path = __toESM(require("path"));
var os = __toESM(require("os"));
var CLOUDFLARED_DIR = path.join(os.homedir(), ".antigravity-remote");
var Tunnel = class {
  logger;
  process = null;
  url = "";
  status = "stopped";
  onUrlReady = null;
  constructor(logger = console.log) {
    this.logger = logger;
  }
  log(msg) {
    this.logger(`[Tunnel] ${msg}`);
  }
  getBinaryPath() {
    const ext = os.platform() === "win32" ? ".exe" : "";
    return path.join(CLOUDFLARED_DIR, `cloudflared${ext}`);
  }
  getDownloadUrl() {
    const platform2 = os.platform();
    const arch2 = os.arch();
    if (platform2 === "win32") {
      return arch2 === "x64" ? "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-amd64.exe" : "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-windows-386.exe";
    }
    if (platform2 === "darwin") {
      return arch2 === "arm64" ? "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-arm64.tgz" : "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-darwin-amd64.tgz";
    }
    return arch2 === "x64" ? "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64" : "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-arm64";
  }
  isInstalled() {
    const binPath = this.getBinaryPath();
    if (!fs.existsSync(binPath))
      return false;
    try {
      const header = Buffer.alloc(2);
      const fd = fs.openSync(binPath, "r");
      fs.readSync(fd, header, 0, 2, 0);
      fs.closeSync(fd);
      if (header[0] === 31 && header[1] === 139) {
        this.log("Detected corrupt cloudflared (tgz saved as binary). Cleaning up...");
        fs.unlinkSync(binPath);
        return false;
      }
    } catch {
    }
    return true;
  }
  async download() {
    if (this.isInstalled()) {
      this.log("cloudflared already installed");
      return true;
    }
    this.log("Downloading cloudflared...");
    if (!fs.existsSync(CLOUDFLARED_DIR)) {
      fs.mkdirSync(CLOUDFLARED_DIR, { recursive: true });
    }
    const downloadUrl = this.getDownloadUrl();
    const binaryPath = this.getBinaryPath();
    const platform2 = os.platform();
    try {
      if (platform2 === "darwin") {
        const tgzPath = path.join(CLOUDFLARED_DIR, "cloudflared.tgz");
        await this.downloadFile(downloadUrl, tgzPath);
        this.log("Extracting cloudflared from tgz...");
        (0, import_child_process.execSync)(`tar -xzf "${tgzPath}" -C "${CLOUDFLARED_DIR}"`, { timeout: 3e4 });
        try {
          fs.unlinkSync(tgzPath);
        } catch {
        }
        if (!fs.existsSync(binaryPath)) {
          throw new Error("cloudflared binary not found after extraction");
        }
      } else {
        await this.downloadFile(downloadUrl, binaryPath);
      }
      if (platform2 !== "win32") {
        fs.chmodSync(binaryPath, 493);
      }
      this.log("cloudflared downloaded successfully");
      return true;
    } catch (err) {
      this.log(`Download failed: ${err.message}`);
      return false;
    }
  }
  downloadFile(url, dest, redirects = 0) {
    if (redirects > 5)
      return Promise.reject(new Error("Too many redirects"));
    return new Promise((resolve, reject) => {
      const protocol = url.startsWith("https") ? https : http;
      protocol.get(url, { headers: { "User-Agent": "antigravity-remote-control" } }, (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          return this.downloadFile(res.headers.location, dest, redirects + 1).then(resolve).catch(reject);
        }
        if (res.statusCode !== 200) {
          return reject(new Error(`HTTP ${res.statusCode}`));
        }
        const file = fs.createWriteStream(dest);
        res.pipe(file);
        file.on("finish", () => {
          file.close();
          resolve();
        });
        file.on("error", (err) => {
          try {
            fs.unlinkSync(dest);
          } catch {
          }
          reject(err);
        });
      }).on("error", reject);
    });
  }
  async startQuick(localPort) {
    if (!this.isInstalled()) {
      const downloaded = await this.download();
      if (!downloaded)
        throw new Error("Failed to download cloudflared");
    }
    this.status = "starting";
    this.stop();
    this.killStaleProcesses();
    return new Promise((resolve, reject) => {
      this.process = (0, import_child_process.spawn)(this.getBinaryPath(), [
        "tunnel",
        "--url",
        `http://localhost:${localPort}`
      ], { stdio: ["pipe", "pipe", "pipe"] });
      let urlFound = false;
      const timeout = setTimeout(() => {
        if (!urlFound) {
          this.status = "error";
          reject(new Error("Tunnel URL not found within 30s"));
        }
      }, 3e4);
      const handleOutput = (data) => {
        const output = data.toString();
        const match = output.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/);
        if (match && !urlFound) {
          urlFound = true;
          clearTimeout(timeout);
          this.url = match[0];
          this.status = "running";
          this.log(`Quick Tunnel ready: ${this.url}`);
          if (this.onUrlReady)
            this.onUrlReady(this.url);
          resolve(this.url);
        }
      };
      this.process.stdout?.on("data", handleOutput);
      this.process.stderr?.on("data", handleOutput);
      this.process.on("error", (err) => {
        clearTimeout(timeout);
        this.status = "error";
        this.log(`Process error: ${err.message}`);
        reject(err);
      });
      this.process.on("exit", (code) => {
        if (this.status === "running") {
          this.status = "stopped";
          this.log(`Tunnel exited (code ${code})`);
        }
      });
    });
  }
  async startTailscale(localPort) {
    this.status = "starting";
    this.stop();
    this.killStaleProcesses();
    try { (0, import_child_process.execSync)("tailscale serve --https=443 off", { stdio: "ignore", timeout: 5000 }); } catch {}
    return new Promise((resolve, reject) => {
      this.process = (0, import_child_process.spawn)("tailscale", ["serve", localPort.toString()], { stdio: ["pipe", "pipe", "pipe"] });
      let urlFound = false;
      const timeout = setTimeout(() => {
        if (!urlFound) {
          this.status = "error";
          reject(new Error("Tailscale URL not found within 15s"));
        }
      }, 15e3);
      const handleOutput = (data) => {
        const output = data.toString();
        const match = output.match(/https:\/\/[^\s]+/);
        if (match && !urlFound) {
          urlFound = true;
          clearTimeout(timeout);
          this.url = match[0];
          this.status = "running";
          this.log(`Tailscale Tunnel ready: ${this.url}`);
          if (this.onUrlReady) this.onUrlReady(this.url);
          resolve(this.url);
        }
      };
      this.process.stdout?.on("data", handleOutput);
      this.process.stderr?.on("data", handleOutput);
      this.process.on("error", (err) => {
        clearTimeout(timeout);
        this.status = "error";
        this.log(`Process error: ${err.message}`);
        reject(err);
      });
      this.process.on("exit", (code) => {
        if (this.status === "running") {
          this.status = "stopped";
          this.log(`Tailscale exited (code ${code})`);
        }
        try { (0, import_child_process.execSync)("tailscale serve --https=443 off", { stdio: "ignore" }); } catch {}
      });
    });
  }
  async startNamed(localPort, tunnelName, customDomain) {
    if (!this.isInstalled()) {
      const downloaded = await this.download();
      if (!downloaded)
        throw new Error("Failed to download cloudflared");
    }
    this.status = "starting";
    this.stop();
    this.killStaleProcesses();
    return new Promise((resolve, reject) => {
      this.process = (0, import_child_process.spawn)(this.getBinaryPath(), [
        "tunnel",
        "run",
        tunnelName
      ], { stdio: ["pipe", "pipe", "pipe"] });
      this.url = customDomain ? customDomain.startsWith("https://") ? customDomain : `https://${customDomain}` : `https://${tunnelName}.cfargotunnel.com`;
      this.status = "running";
      this.log(`Named Tunnel: ${this.url}`);
      this.process.stderr?.on("data", (data) => {
        const output = data.toString();
        if (output.includes("ERR") || output.includes("error")) {
          this.log(`[stderr] ${output.trim()}`);
        }
      });
      this.process.on("error", (err) => {
        this.status = "error";
        reject(err);
      });
      this.process.on("exit", (code) => {
        if (this.status === "running") {
          this.status = "stopped";
          this.log(`Named tunnel exited (code ${code})`);
        }
      });
      setTimeout(() => resolve(this.url), 3e3);
    });
  }
  stop() {
    if (this.process) {
      this.log("Stopping tunnel...");
      try {
        this.process.kill("SIGTERM");
        const proc = this.process;
        setTimeout(() => {
          try {
            if (!proc.killed)
              proc.kill("SIGKILL");
          } catch {
          }
        }, 2e3);
      } catch (e) {
        this.log(`Kill error: ${e.message}`);
      }
      this.process = null;
      this.url = "";
      this.status = "stopped";
    }
  }
  killStaleProcesses() {
    try {
      if (os.platform() === "win32") {
        (0, import_child_process.execSync)("taskkill /F /IM cloudflared.exe /T 2>nul", { timeout: 5e3, stdio: "ignore" });
      } else {
        (0, import_child_process.execSync)("pkill -9 -f cloudflared 2>/dev/null || true", { timeout: 5e3, stdio: "ignore" });
      }
      this.log("Killed stale cloudflared processes");
    } catch {
    }
  }
  getStatus() {
    return {
      status: this.status,
      url: this.url,
      installed: this.isInstalled()
    };
  }
  // ─── One-Click Auto-Setup ─────────────────────────────────────────
  cfDir = path.join(os.homedir(), ".cloudflared");
  isLoggedIn() {
    return fs.existsSync(path.join(this.cfDir, "cert.pem"));
  }
  /** Run `cloudflared tunnel login` — opens browser for OAuth. Returns when cert.pem appears. */
  async login() {
    if (this.isLoggedIn()) {
      this.log("Already logged in to Cloudflare");
      return;
    }
    this.log("Opening browser for Cloudflare login...");
    const child = (0, import_child_process.spawn)(this.getBinaryPath(), ["tunnel", "login"], {
      stdio: ["pipe", "pipe", "pipe"]
    });
    return new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        child.kill();
        reject(new Error("Login timed out (120s). Please try again."));
      }, 12e4);
      const check = setInterval(() => {
        if (this.isLoggedIn()) {
          clearInterval(check);
          clearTimeout(timeout);
          child.kill();
          this.log("Cloudflare login successful");
          resolve();
        }
      }, 1e3);
      child.on("exit", () => {
        clearInterval(check);
        clearTimeout(timeout);
        if (this.isLoggedIn())
          resolve();
        else
          reject(new Error("Login process exited without completing authentication"));
      });
      child.on("error", (err) => {
        clearInterval(check);
        clearTimeout(timeout);
        reject(err);
      });
    });
  }
  /** Create a named tunnel. Returns tunnel UUID. */
  async createTunnel(name) {
    this.log(`Creating tunnel: ${name}`);
    try {
      const output = (0, import_child_process.execSync)(
        `"${this.getBinaryPath()}" tunnel create ${name}`,
        { timeout: 3e4, encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
      );
      this.log(`Tunnel created: ${output.trim()}`);
    } catch (e) {
      const stderr = e.stderr?.toString() || e.message;
      if (stderr.includes("already exists")) {
        this.log(`Tunnel "${name}" already exists \u2014 using existing`);
      } else {
        throw new Error(`Failed to create tunnel: ${stderr}`);
      }
    }
    return this.getTunnelId(name);
  }
  /** Get tunnel UUID by name from credentials files */
  getTunnelId(name) {
    try {
      const output = (0, import_child_process.execSync)(
        `"${this.getBinaryPath()}" tunnel list -o json`,
        { timeout: 15e3, encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
      );
      const tunnels = JSON.parse(output.trim());
      const found = tunnels.find((t) => t.name === name);
      if (found)
        return found.id;
    } catch {
    }
    try {
      const files = fs.readdirSync(this.cfDir).filter((f) => f.endsWith(".json") && f !== "config.json");
      for (const file of files) {
        try {
          const cred = JSON.parse(fs.readFileSync(path.join(this.cfDir, file), "utf-8"));
          if (cred.TunnelName === name || cred.TunnelID) {
            return cred.TunnelID || file.replace(".json", "");
          }
        } catch {
        }
      }
    } catch {
    }
    throw new Error(`Cannot find tunnel ID for "${name}"`);
  }
  /** Generate ~/.cloudflared/config.yml */
  generateConfig(tunnelId, domain, localPort = 3500) {
    const credPath = path.join(this.cfDir, `${tunnelId}.json`);
    const configPath = path.join(this.cfDir, "config.yml");
    const config = [
      `tunnel: ${tunnelId}`,
      `credentials-file: ${credPath}`,
      "",
      "ingress:",
      `  - hostname: ${domain}`,
      `    service: http://localhost:${localPort}`,
      "  - service: http_status:404"
    ].join("\n");
    fs.writeFileSync(configPath, config, "utf-8");
    this.log(`Config written to ${configPath}`);
  }
  /** Route DNS: create CNAME for domain → tunnel */
  async routeDns(name, domain) {
    this.log(`Routing DNS: ${domain} \u2192 tunnel "${name}"`);
    try {
      (0, import_child_process.execSync)(
        `"${this.getBinaryPath()}" tunnel route dns "${name}" "${domain}"`,
        { timeout: 3e4, encoding: "utf-8", stdio: ["pipe", "pipe", "pipe"] }
      );
      this.log(`DNS routed: ${domain}`);
    } catch (e) {
      const stderr = e.stderr?.toString() || "";
      if (stderr.includes("already exists") || stderr.includes("CNAME")) {
        this.log(`DNS record for ${domain} already exists \u2014 OK`);
      } else {
        throw new Error(`Failed to route DNS: ${stderr || e.message}`);
      }
    }
  }
  /**
   * One-click auto-setup: login → create → config → route → start
   * @param domain - Custom domain (e.g. remote.donomi.com)
   * @param localPort - Local proxy port
   * @param onProgress - Callback for UI progress updates
   */
  async autoSetup(domain, localPort = 3500, onProgress) {
    const notify = onProgress || (() => {
    });
    const total = 5;
    const tunnelName = domain.split(".")[0] + "-rc";
    if (!this.isInstalled()) {
      notify(0, total, "Downloading cloudflared...");
      const ok = await this.download();
      if (!ok)
        throw new Error("Failed to download cloudflared");
    }
    notify(1, total, "Logging in to Cloudflare (check browser)...");
    await this.login();
    notify(2, total, `Creating tunnel "${tunnelName}"...`);
    const tunnelId = await this.createTunnel(tunnelName);
    notify(3, total, "Generating config.yml...");
    this.generateConfig(tunnelId, domain, localPort);
    notify(4, total, `Routing DNS: ${domain}...`);
    await this.routeDns(tunnelName, domain);
    notify(5, total, "Starting tunnel...");
    const url = await this.startNamed(localPort, tunnelName, domain);
    return { tunnelName, tunnelId, url };
  }
};

// src/proxy-manager.ts
var import_child_process2 = require("child_process");
var path2 = __toESM(require("path"));
var http2 = __toESM(require("http"));
var net = __toESM(require("net"));
var fs2 = __toESM(require("fs"));
var ProxyManager = class _ProxyManager {
  logger;
  process = null;
  port;
  extensionPath;
  globalStoragePath;
  _authKey = "";
  constructor(extensionPath, port, logger = console.log, globalStoragePath) {
    this.extensionPath = extensionPath;
    this.port = port;
    this.logger = logger;
    this.globalStoragePath = globalStoragePath || path2.join(extensionPath, "dist", "proxy");
  }
  log(msg) {
    this.logger(`[Proxy] ${msg}`);
  }
  /**
   * Check if a specific port is available.
   * Tests BOTH IPv4 (0.0.0.0) AND IPv6 (::) — server.js binds on :: (dual-stack)
   * so we must ensure neither address family is occupied.
   */
  static isPortFree(port) {
    return new Promise((resolve) => {
      const server4 = net.createServer();
      server4.once("error", () => resolve(false));
      server4.once("listening", () => {
        server4.close(() => {
          const server6 = net.createServer();
          server6.once("error", () => resolve(false));
          server6.once("listening", () => {
            server6.close(() => resolve(true));
          });
          server6.listen(port, "::");
        });
      });
      server4.listen(port, "0.0.0.0");
    });
  }
  /**
   * Kill any process currently listening on the given port.
   * Uses platform-specific commands (lsof on macOS/Linux, netstat on Windows).
   */
  killProcessOnPort(port) {
    this.log(`Checking for stale processes on port ${port}...`);
    const killedPids = /* @__PURE__ */ new Set();
    try {
      const platform2 = process.platform;
      if (platform2 === "darwin" || platform2 === "linux") {
        const output = (0, import_child_process2.execSync)(`lsof -ti:${port} 2>/dev/null`, { encoding: "utf8" }).trim();
        if (output) {
          const pids = output.split("\n").map((p) => p.trim()).filter(Boolean);
          for (const pid of pids) {
            try {
              (0, import_child_process2.execSync)(`kill -9 ${pid} 2>/dev/null`);
              this.log(`Killed stale process ${pid} on port ${port}`);
              killedPids.add(pid);
            } catch {
            }
          }
        } else {
          this.log(`No stale process found on port ${port}`);
        }
      } else if (platform2 === "win32") {
        try {
          const output = (0, import_child_process2.execSync)(
            `netstat -ano | findstr LISTENING`,
            { encoding: "utf8" }
          ).trim();
          if (output) {
            const lines = output.split("\n");
            const pids = /* @__PURE__ */ new Set();
            const portRegex = new RegExp(`:${port}\\s`);
            for (const line of lines) {
              if (!portRegex.test(line))
                continue;
              const parts = line.trim().split(/\s+/);
              const pid = parts[parts.length - 1];
              if (pid && pid !== "0")
                pids.add(pid);
            }
            if (pids.size > 0) {
              this.log(`[netstat] Found ${pids.size} process(es) on port ${port}: ${[...pids].join(", ")}`);
              for (const pid of pids) {
                try {
                  (0, import_child_process2.execSync)(`taskkill /F /PID ${pid} 2>nul`);
                  this.log(`Killed stale process ${pid} on port ${port}`);
                  killedPids.add(pid);
                } catch {
                }
              }
            } else {
              this.log(`[netstat] No process found on port ${port}`);
            }
          }
        } catch {
          this.log(`[netstat] scan clean for port ${port}`);
        }
        try {
          const ps = path2.join(
            process.env.SystemRoot || "C:\\Windows",
            "System32",
            "WindowsPowerShell",
            "v1.0",
            "powershell.exe"
          );
          const cmd = `Get-NetTCPConnection -LocalPort ${port} -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess`;
          const psOutput = (0, import_child_process2.execSync)(`"${ps}" -NoProfile -Command "${cmd}"`, {
            encoding: "utf8",
            timeout: 8e3
          }).trim();
          if (psOutput) {
            const psPids = new Set(psOutput.split("\n").map((p) => p.trim()).filter(Boolean));
            for (const pid of psPids) {
              if (!killedPids.has(pid)) {
                try {
                  (0, import_child_process2.execSync)(`taskkill /F /PID ${pid} 2>nul`);
                  this.log(`[PS fallback] Killed process ${pid} on port ${port}`);
                  killedPids.add(pid);
                } catch {
                }
              }
            }
          }
        } catch {
          this.log(`[PS fallback] skipped for port ${port}`);
        }
      }
    } catch {
      this.log(`No process detected on port ${port} (clean)`);
    }
    if (killedPids.size === 0) {
      this.log(`Port ${port} appears clean \u2014 no stale processes found`);
    } else {
      this.log(`Cleaned ${killedPids.size} stale process(es) from port ${port}`);
    }
  }
  /**
   * Find an available port starting from the preferred port.
   * Scans up to maxAttempts ports in sequence.
   */
  async findAvailablePort(preferred, maxAttempts = 20) {
    for (let i = 0; i < maxAttempts; i++) {
      const candidate = preferred + i;
      if (await _ProxyManager.isPortFree(candidate)) {
        if (i > 0)
          this.log(`Port ${preferred} busy, using ${candidate} instead`);
        return candidate;
      }
    }
    throw new Error(`No available port found in range ${preferred}-${preferred + maxAttempts - 1}`);
  }
  /**
   * Start the RC proxy process.
   * Kills any stale process on the preferred port, then starts fresh.
   */
  async start() {
    if (this.process) {
      this.log("Proxy already running");
      return;
    }
    const MAX_KILL_ATTEMPTS = 3;
    for (let attempt = 1; attempt <= MAX_KILL_ATTEMPTS; attempt++) {
      this.killProcessOnPort(this.port);
      const delay = 300 * attempt;
      await new Promise((r) => setTimeout(r, delay));
      if (await _ProxyManager.isPortFree(this.port)) {
        this.log(`Port ${this.port} confirmed free (attempt ${attempt})`);
        break;
      }
      if (attempt === MAX_KILL_ATTEMPTS) {
        this.log(`\u26A0\uFE0F Port ${this.port} still busy after ${MAX_KILL_ATTEMPTS} kill attempts \u2014 will try port scan`);
      }
    }
    this.port = await this.findAvailablePort(this.port);
    const proxyEntry = path2.join(this.extensionPath, "dist", "proxy", "server.js");
    const webDir = path2.join(this.extensionPath, "dist", "web");
    const webIndex = path2.join(webDir, "index.html");
    this.log(`ExtensionPath: ${this.extensionPath}`);
    this.log(`Web dir: ${webDir} (exists: ${fs2.existsSync(webDir)}, index: ${fs2.existsSync(webIndex)})`);
    this.log(`Starting proxy: ${proxyEntry} on port ${this.port}`);
    this.process = (0, import_child_process2.fork)(proxyEntry, ["--port", String(this.port)], {
      env: {
        ...process.env,
        PORT: String(this.port),
        // Tell proxy where to find the static web files
        WEB_DIST_PATH: path2.join(this.extensionPath, "dist", "web"),
        // Persistent settings dir — survives extension updates
        SETTINGS_DIR: this.globalStoragePath,
        // Auth key — when set, proxy requires X-Auth-Key header
        ...this._authKey ? { AUTH_KEY: this._authKey } : {}
      },
      stdio: ["pipe", "pipe", "pipe", "ipc"],
      cwd: path2.join(this.extensionPath, "dist", "proxy")
    });
    this.process.stdout?.on("data", (data) => {
      this.log(data.toString().trim());
    });
    this.process.stderr?.on("data", (data) => {
      this.log(`[stderr] ${data.toString().trim()}`);
    });
    this.process.on("error", (err) => {
      this.log(`Process error: ${err.message}`);
      this.process = null;
    });
    let earlyExit = false;
    let earlyExitCode = null;
    this.process.on("exit", (code, signal) => {
      this.log(`Process exited (code=${code}, signal=${signal})`);
      earlyExit = true;
      earlyExitCode = code;
      this.process = null;
    });
    const timeoutMs = process.platform === "win32" ? 2e4 : 1e4;
    const healthy = await this.waitForHealth(timeoutMs);
    if (healthy) {
      this.log(`Proxy ready on port ${this.port}`);
    } else {
      if (!earlyExit) {
        this.log(`\u274C Proxy health check timed out after ${timeoutMs / 1e3}s on port ${this.port}`);
        try {
          if (process.platform === "win32") {
            const diag = (0, import_child_process2.execSync)(`netstat -ano | findstr :${this.port}`, {
              encoding: "utf8",
              timeout: 3e3
            }).trim();
            if (diag) {
              this.log(`Port ${this.port} diagnostic:
${diag}`);
            }
          }
        } catch {
        }
      } else {
        this.log(`\u274C Proxy crashed immediately (exit code: ${earlyExitCode})`);
      }
      this.stop();
      const reason = earlyExit ? `Proxy crashed on startup (exit code: ${earlyExitCode})` : `Proxy failed to start on port ${this.port} (timeout ${timeoutMs / 1e3}s)`;
      throw new Error(`${reason} \u2014 check Output panel for details`);
    }
  }
  /**
   * Stop the proxy process.
   */
  stop() {
    if (this.process) {
      this.log("Stopping proxy...");
      try {
        this.process.kill("SIGTERM");
        const proc = this.process;
        setTimeout(() => {
          try {
            if (!proc.killed)
              proc.kill("SIGKILL");
          } catch {
          }
        }, 2e3);
      } catch (e) {
        this.log(`Kill error: ${e.message}`);
      }
      this.process = null;
    }
  }
  /**
   * Check if proxy is running and healthy.
   */
  async isHealthy() {
    return new Promise((resolve) => {
      const req = http2.get(`http://127.0.0.1:${this.port}/api/status`, { timeout: 3e3 }, (res) => {
        let data = "";
        res.on("data", (chunk) => data += chunk);
        res.on("end", () => {
          try {
            const json = JSON.parse(data);
            resolve(json.detected !== void 0);
          } catch {
            resolve(false);
          }
        });
      });
      req.on("error", () => resolve(false));
      req.on("timeout", () => {
        req.destroy();
        resolve(false);
      });
    });
  }
  /**
   * Wait for the proxy health endpoint to respond.
   * Returns true if healthy, false if timed out.
   */
  async waitForHealth(timeoutMs) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (await this.isHealthy())
        return true;
      await new Promise((r) => setTimeout(r, 500));
    }
    this.log("Warning: proxy health check timed out");
    return false;
  }
  get isRunning() {
    return this.process !== null;
  }
  get proxyPort() {
    return this.port;
  }
  set authKey(key) {
    this._authKey = key;
  }
  /**
   * Restart the proxy on the SAME port.
   * Critical for auth key changes — avoids port drift that breaks Cloudflare tunnel.
   * Waits for old process to fully exit and port to be released before starting again.
   */
  async restart() {
    const preservedPort = this.port;
    this.log(`Restarting proxy (preserving port ${preservedPort})...`);
    this.stop();
    const MAX_KILL_ATTEMPTS = 3;
    for (let attempt = 1; attempt <= MAX_KILL_ATTEMPTS; attempt++) {
      this.killProcessOnPort(preservedPort);
      const delay = 300 * attempt;
      await new Promise((r) => setTimeout(r, delay));
      if (await _ProxyManager.isPortFree(preservedPort)) {
        this.log(`Port ${preservedPort} freed (attempt ${attempt})`);
        break;
      }
      if (attempt === MAX_KILL_ATTEMPTS) {
        this.log(`\u26A0\uFE0F Port ${preservedPort} still busy after ${MAX_KILL_ATTEMPTS} restart kill attempts`);
      }
    }
    const start = Date.now();
    while (Date.now() - start < 5e3) {
      if (await _ProxyManager.isPortFree(preservedPort))
        break;
      await new Promise((r) => setTimeout(r, 300));
    }
    this.port = preservedPort;
    const proxyEntry = path2.join(this.extensionPath, "dist", "proxy", "server.js");
    this.log(`Starting proxy: ${proxyEntry} on port ${this.port}`);
    this.process = (0, import_child_process2.fork)(proxyEntry, ["--port", String(this.port)], {
      env: {
        ...process.env,
        PORT: String(this.port),
        WEB_DIST_PATH: path2.join(this.extensionPath, "dist", "web"),
        SETTINGS_DIR: this.globalStoragePath,
        ...this._authKey ? { AUTH_KEY: this._authKey } : {}
      },
      stdio: ["pipe", "pipe", "pipe", "ipc"],
      cwd: path2.join(this.extensionPath, "dist", "proxy")
    });
    this.process.stdout?.on("data", (data) => {
      this.log(data.toString().trim());
    });
    this.process.stderr?.on("data", (data) => {
      this.log(`[stderr] ${data.toString().trim()}`);
    });
    this.process.on("error", (err) => {
      this.log(`Process error: ${err.message}`);
      this.process = null;
    });
    this.process.on("exit", (code, signal) => {
      this.log(`Process exited (code=${code}, signal=${signal})`);
      this.process = null;
    });
    const timeoutMs = process.platform === "win32" ? 15e3 : 1e4;
    const healthy = await this.waitForHealth(timeoutMs);
    if (healthy) {
      this.log(`Proxy restarted on port ${this.port}`);
    } else {
      try {
        if (process.platform === "win32") {
          const diag = (0, import_child_process2.execSync)(`netstat -ano | findstr :${this.port}`, {
            encoding: "utf8",
            timeout: 3e3
          }).trim();
          if (diag)
            this.log(`Port ${this.port} restart diagnostic:
${diag}`);
        }
      } catch {
      }
      this.log(`\u274C Proxy restart failed on port ${this.port}`);
      this.stop();
      throw new Error(`Proxy restart failed on port ${this.port}`);
    }
  }
};

// src/extension.ts
var outputChannel;
var statusBarItem;
var globalContext;
var tunnel;
var proxyManager;
var isEnabled = false;
var isToggling = false;
var shortUrl = "";
var gatewayUrl = "";
var settingsPanel = null;
var PREFERRED_PORT = 3500;
function getLanIp() {
  const nets = os2.networkInterfaces();
  for (const name of Object.keys(nets)) {
    for (const net2 of nets[name] || []) {
      if (net2.family === "IPv4" && !net2.internal) {
        return net2.address;
      }
    }
  }
  return "";
}
function log(msg) {
  const timestamp = (/* @__PURE__ */ new Date()).toLocaleTimeString();
  const line = `[${timestamp}] ${msg}`;
  if (outputChannel)
    outputChannel.appendLine(line);
}
async function activate(context) {
  globalContext = context;
  outputChannel = vscode.window.createOutputChannel("Remote Control");
  context.subscriptions.push(outputChannel);
  tunnel = new Tunnel(log);
  proxyManager = new ProxyManager(context.extensionPath, PREFERRED_PORT, log, context.globalStorageUri.fsPath);
  statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 200);
  statusBarItem.command = "remote-control.openSettings";
  statusBarItem.show();
  context.subscriptions.push(statusBarItem);
  updateStatusBar();
  context.subscriptions.push(
    vscode.commands.registerCommand("remote-control.toggle", () => handleToggle()),
    vscode.commands.registerCommand("remote-control.showQR", () => showQRCode()),
    vscode.commands.registerCommand("remote-control.copyUrl", () => {
      const url = shortUrl || tunnel.url;
      if (url) {
        vscode.env.clipboard.writeText(url);
        vscode.window.showInformationMessage(`\u2705 Copied: ${url}`);
      } else {
        vscode.window.showWarningMessage("No tunnel URL available yet");
      }
    }),
    vscode.commands.registerCommand("remote-control.openSettings", () => openSettingsPanel())
  );
  const extPkg = require(path3.join(context.extensionPath, "package.json"));
  log(`Antigravity Remote Control v${extPkg.version}`);
  log(`  ExtPath: ${context.extensionPath}`);
  log(`  Storage: ${context.globalStorageUri.fsPath}`);
  const distWeb = path3.join(context.extensionPath, "dist", "web");
  const distWebIndex = path3.join(distWeb, "index.html");
  const distProxy = path3.join(context.extensionPath, "dist", "proxy", "server.js");
  log(`  dist/web: ${fs3.existsSync(distWeb)} | index.html: ${fs3.existsSync(distWebIndex)}`);
  log(`  dist/proxy/server.js: ${fs3.existsSync(distProxy)}`);
  if (!fs3.existsSync(distProxy)) {
    log("\u274C CRITICAL: dist/proxy/server.js missing! Extension cannot function.");
    vscode.window.showErrorMessage(
      "AG Remote: proxy not found at " + distProxy + ". Please reinstall the extension.",
      "OK"
    );
    return;
  }
  if (!fs3.existsSync(distWebIndex)) {
    log("\u26A0\uFE0F WARN: dist/web/index.html missing! Dashboard will not load properly.");
    vscode.window.showWarningMessage(
      "AG Remote: Dashboard files missing. API will work but web UI may not load.",
      "OK"
    );
  }
  const wasEnabled = context.globalState.get("remote-control-enabled", false);
  if (wasEnabled) {
    log("Auto-starting (was enabled before)");
    handleToggle();
  }
  const pkg = require(path3.join(context.extensionPath, "package.json"));
  const currentVersion = pkg.version;
  const savedVersion = context.globalState.get("rc-ext-version", "");
  if (savedVersion !== currentVersion) {
    const isFirstInstall = !savedVersion;
    const label = isFirstInstall ? "installed" : `updated to v${currentVersion}`;
    context.globalState.update("rc-ext-version", currentVersion);
    log(`[Welcome] AG Remote ${label}`);
    vscode.window.showInformationMessage(
      `\u{1F3AE} AG Remote v${currentVersion} ${isFirstInstall ? "installed!" : "updated!"}`,
      "Open Settings"
    ).then((action) => {
      if (action === "Open Settings")
        openSettingsPanel();
    });
  }
}
async function handleToggle() {
  if (isToggling)
    return;
  isToggling = true;
  const safety = setTimeout(() => {
    if (isToggling) {
      isToggling = false;
      updateStatusBar();
    }
  }, 6e4);
  try {
    if (isEnabled) {
      await stopRemote();
    } else {
      await startRemote();
    }
    updateStatusBar();
    refreshSettingsPanel();
  } finally {
    clearTimeout(safety);
    isToggling = false;
  }
}
async function startRemote() {
  try {
    proxyManager.authKey = globalContext.globalState.get("rc-auth-key") || "";
    await proxyManager.start();
    const actualPort = proxyManager.proxyPort;
    log(`Proxy running on port ${actualPort}`);
    const vscConfig = vscode.workspace.getConfiguration("remote-control");
    const tunnelMode = globalContext.globalState.get("rc-tunnel-mode") || vscConfig.get("tunnelMode", "quick");
    let tunnelName = globalContext.globalState.get("rc-tunnel-name") || vscConfig.get("tunnelName", "");
    const customDomain = globalContext.globalState.get("rc-tunnel-domain") || vscConfig.get("customDomain", "");
    if (tunnelMode === "named" && !tunnelName && customDomain) {
      tunnelName = customDomain.split(".")[0] + "-rc";
      log(`Derived tunnelName from domain: ${tunnelName}`);
    }
    log(`Tunnel config resolved: mode=${tunnelMode}, name=${tunnelName}, domain=${customDomain}`);
    if (tunnelMode === "tailscale") {
      await tunnel.startTailscale(actualPort);
    } else if (tunnelMode === "named" && tunnelName) {
      await tunnel.startNamed(actualPort, tunnelName, customDomain || void 0);
    } else {
      await tunnel.startQuick(actualPort);
    }
    log(`\u{1F3AE} Tunnel URL: ${tunnel.url}`);
    gatewayUrl = "";
    shortUrl = "";
    isEnabled = true;
    await globalContext.globalState.update("remote-control-enabled", true);
    updateStatusBar();
    const displayUrl = tunnel.url;
    vscode.window.showInformationMessage(
      `\u{1F3AE} Remote Control ON! ${displayUrl}`,
      "Show QR",
      "Copy URL"
    ).then((choice) => {
      if (choice === "Show QR")
        showQRCode();
      if (choice === "Copy URL")
        vscode.env.clipboard.writeText(displayUrl);
    });
  } catch (err) {
    log(`Start failed: ${err.message}`);
    proxyManager.stop();
    tunnel.stop();
    isEnabled = false;
    vscode.window.showErrorMessage(`Remote Control failed: ${err.message}`);
  }
}
async function stopRemote() {
  tunnel.stop();
  proxyManager.stop();
  isEnabled = false;
  shortUrl = "";
  await globalContext.globalState.update("remote-control-enabled", false);
  log("Remote Control stopped");
}
function updateStatusBar() {
  if (isEnabled) {
    statusBarItem.text = "$(broadcast) AG Remote \u{1F4F1}";
    statusBarItem.backgroundColor = new vscode.ThemeColor("statusBarItem.warningBackground");
  } else {
    statusBarItem.text = "$(broadcast) AG Remote";
    statusBarItem.backgroundColor = void 0;
  }
  const tip = new vscode.MarkdownString("", true);
  tip.isTrusted = true;
  tip.supportThemeIcons = true;
  if (isEnabled) {
    tip.appendMarkdown("### $(broadcast) AG Remote \u2014 **ON**\n\n");
    tip.appendMarkdown(`$(globe) Tunnel: **${tunnel.url || "Starting..."}**

`);
    tip.appendMarkdown("---\n\n");
    tip.appendMarkdown([
      "$(circle-slash) [Turn OFF](command:remote-control.toggle)",
      "$(device-mobile) [QR Code](command:remote-control.showQR)",
      "$(clippy) [Copy URL](command:remote-control.copyUrl)",
      "$(gear) [Settings](command:remote-control.openSettings)"
    ].join(" | "));
  } else {
    tip.appendMarkdown("### $(broadcast) AG Remote \u2014 **OFF**\n\n");
    tip.appendMarkdown("Click to start remote access.\n\n");
    tip.appendMarkdown("---\n\n");
    tip.appendMarkdown([
      "$(play) [Turn ON](command:remote-control.toggle)",
      "$(gear) [Settings](command:remote-control.openSettings)"
    ].join(" | "));
  }
  statusBarItem.tooltip = tip;
}
function showQRCode() {
  if (!tunnel.url) {
    vscode.window.showWarningMessage("Start Remote Control first!");
    return;
  }
  const displayUrl = tunnel.url;
  const panel = vscode.window.createWebviewPanel(
    "remoteControlQR",
    "\u{1F4F1} Scan to Connect",
    vscode.ViewColumn.One,
    { enableScripts: true }
  );
  panel.webview.html = `<!DOCTYPE html>
<html>
<head>
    <style>
        body { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 80vh; background: #1e1e2e; color: #cdd6f4; font-family: -apple-system, sans-serif; }
        #qr { margin: 20px; }
        #qr svg { border-radius: 12px; }
        .url { font-family: monospace; font-size: 14px; word-break: break-all; max-width: 500px; text-align: center; padding: 16px; background: rgba(255,255,255,0.05); border-radius: 8px; margin: 16px; }
        .hint { color: #6c7086; margin-top: 16px; }
        h1 { font-weight: 300; letter-spacing: -0.5px; }
    </style>
    <script src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js"></script>
</head>
<body>
    <h1>\u{1F4F1} Scan to Connect</h1>
    <div id="qr"></div>
    <div class="url">${displayUrl}</div>
    <p class="hint">Open this URL on your phone to control Antigravity remotely</p>
    <script>
        const qr = qrcode(0, 'M');
        qr.addData('${tunnel.url}');
        qr.make();
        document.getElementById('qr').innerHTML = qr.createSvgTag(8, 0);
    </script>
</body>
</html>`;
}
function getSettingsHTML(webview) {
  const tunnelMode = vscode.workspace.getConfiguration("remote-control").get("tunnelMode", "quick");
  const tunnelName = vscode.workspace.getConfiguration("remote-control").get("tunnelName", "");
  const customDomain = vscode.workspace.getConfiguration("remote-control").get("customDomain", "");
  const displayUrl = tunnel.url || "";
  const hasAuthKey = !!globalContext.globalState.get("rc-auth-key");
  const lanIp = getLanIp();
  const localUrl = `http://localhost:${proxyManager.proxyPort}`;
  const lanUrl = lanIp ? `http://${lanIp}:${proxyManager.proxyPort}` : "";
  const nonce = crypto.randomBytes(16).toString("base64");
  return `<!DOCTYPE html>
<html>
<head>
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}' https://cdn.jsdelivr.net; img-src data:; font-src data:;">
    <style>
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; padding: 24px; background: #1e1e2e; color: #cdd6f4; line-height: 1.5; max-width: 520px; margin: 0 auto; }
        h1 { font-size: 16px; font-weight: 700; letter-spacing: -0.3px; color: #cdd6f4; margin-bottom: 20px; display: flex; align-items: center; gap: 8px; }
        h1 span { font-size: 18px; }

        /* Status Hero */
        .hero { background: linear-gradient(135deg, rgba(137,180,250,0.08), rgba(116,199,236,0.04)); border: 1px solid rgba(137,180,250,0.15); border-radius: 12px; padding: 16px; margin-bottom: 20px; text-align: center; }
        .hero .status-dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 6px; vertical-align: middle; }
        .hero .status-dot.on { background: #a6e3a1; box-shadow: 0 0 8px #a6e3a1; }
        .hero .status-dot.off { background: #585b70; }
        .hero .status-label { font-size: 12px; color: #a6adc8; text-transform: uppercase; letter-spacing: 0.5px; font-weight: 600; }
        .hero .url { font-family: 'SF Mono', 'Fira Code', monospace; font-size: 13px; color: #89b4fa; word-break: break-all; margin: 8px 0; padding: 8px 12px; background: rgba(0,0,0,0.25); border-radius: 8px; }
        .hero .offline-msg { font-size: 12px; color: #585b70; margin: 8px 0; }
        .hero-actions { display: flex; gap: 6px; justify-content: center; margin-top: 10px; flex-wrap: wrap; }

        /* Toggle */
        .toggle-row { display: flex; align-items: center; gap: 14px; padding: 16px 0; margin-bottom: 8px; border-bottom: 1px solid rgba(255,255,255,0.06); }
        .toggle-switch { position: relative; width: 48px; height: 26px; background: #45475a; border-radius: 13px; cursor: pointer; transition: background .25s; flex-shrink: 0; }
        .toggle-switch.on { background: #a6e3a1; }
        .toggle-switch::after { content: ''; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; background: white; border-radius: 50%; transition: transform .25s; box-shadow: 0 1px 3px rgba(0,0,0,0.3); }
        .toggle-switch.on::after { transform: translateX(22px); }
        .toggle-switch.loading { opacity: 0.5; pointer-events: none; }
        .toggle-label { font-size: 14px; font-weight: 600; }
        .toggle-hint { font-size: 11px; color: #6c7086; }

        /* Sections */
        .section { padding: 16px 0; border-bottom: 1px solid rgba(255,255,255,0.06); }
        .section:last-child { border-bottom: none; }
        .section-title { font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; color: #6c7086; margin-bottom: 10px; }

        /* Buttons */
        .btn { border: none; padding: 7px 14px; border-radius: 6px; cursor: pointer; font-size: 12px; font-weight: 600; transition: all .15s; }
        .btn:hover { filter: brightness(1.1); }
        .btn:active { transform: scale(0.97); }
        .btn:disabled { opacity: 0.4; cursor: not-allowed; transform: none; }
        .btn-primary { background: #89b4fa; color: #1e1e2e; }
        .btn-ghost { background: rgba(255,255,255,0.07); color: #cdd6f4; }
        .btn-ghost:hover { background: rgba(255,255,255,0.12); }
        .btn-danger { background: rgba(243,139,168,0.15); color: #f38ba8; }
        .btn-setup { width: 100%; padding: 11px; font-size: 13px; background: linear-gradient(135deg, #89b4fa, #74c7ec); color: #1e1e2e; border-radius: 8px; border: none; cursor: pointer; font-weight: 700; transition: all .2s; }
        .btn-setup:hover { filter: brightness(1.05); transform: translateY(-1px); box-shadow: 0 4px 12px rgba(137,180,250,0.2); }
        .btn-setup:disabled { opacity: 0.5; transform: none; box-shadow: none; }

        /* Inputs */
        .input { background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12); color: #cdd6f4; padding: 8px 12px; border-radius: 6px; font-size: 13px; width: 100%; transition: border-color .2s; }
        .input:focus { outline: none; border-color: #89b4fa; }
        .input::placeholder { color: #585b70; }

        /* Radio */
        .radio-group { display: flex; flex-direction: column; gap: 6px; margin-bottom: 12px; }
        .radio-item { display: flex; align-items: center; gap: 8px; padding: 8px 10px; border-radius: 6px; cursor: pointer; transition: background .15s; font-size: 13px; }
        .radio-item:hover { background: rgba(255,255,255,0.04); }
        .radio-item input[type="radio"] { accent-color: #89b4fa; }
        .radio-item .radio-desc { font-size: 11px; color: #6c7086; margin-left: 22px; margin-top: 2px; }

        /* Utilities */
        .row { display: flex; gap: 8px; align-items: center; }
        .hint { font-size: 11px; color: #6c7086; margin-top: 4px; }
        .feedback { color: #a6e3a1; font-size: 11px; opacity: 0; transition: opacity .25s; margin-left: 6px; }
        .feedback.show { opacity: 1; }
        .feedback.error { color: #f38ba8; }
        .mt8 { margin-top: 8px; }
        .mt12 { margin-top: 12px; }
        .qr-container { text-align: center; padding: 12px; margin-top: 8px; display: none; }
        .qr-container.show { display: block; }
        .qr-container svg { border-radius: 8px; }

        /* Details */
        details { margin-top: 10px; }
        details summary { font-size: 11px; color: #6c7086; cursor: pointer; padding: 6px 0; }
        details summary:hover { color: #a6adc8; }
        details[open] summary { color: #89b4fa; }

        /* Progress */
        .progress-box { margin-top: 10px; padding: 10px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid rgba(255,255,255,0.06); display: none; }
        .progress-bar { height: 3px; background: rgba(255,255,255,0.08); border-radius: 2px; overflow: hidden; margin-top: 6px; }
        .progress-fill { height: 100%; background: #89b4fa; border-radius: 2px; transition: width .3s; width: 0%; }
        .result-box { display: none; margin-top: 10px; padding: 10px; border-radius: 8px; font-size: 12px; }
        .spinner { display: inline-block; width: 12px; height: 12px; border: 2px solid rgba(255,255,255,0.2); border-top-color: #89b4fa; border-radius: 50%; animation: spin .6s linear infinite; margin-right: 6px; vertical-align: middle; }
        @keyframes spin { to { transform: rotate(360deg); } }

        /* Status indicator */
        .auth-status { display: flex; align-items: center; gap: 6px; margin-top: 8px; font-size: 12px; }
        .auth-dot { width: 6px; height: 6px; border-radius: 50%; }
        .auth-dot.on { background: #a6e3a1; }
        .auth-dot.off { background: #585b70; }

        /* LAN card */
        .lan-grid { display: flex; gap: 10px; flex-wrap: wrap; margin-top: 8px; }
        .lan-item { flex: 1; min-width: 180px; padding: 10px; background: rgba(255,255,255,0.03); border-radius: 8px; border: 1px solid rgba(255,255,255,0.06); }
        .lan-item .label { font-size: 10px; color: #6c7086; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 4px; }
        .lan-item .url { font-family: monospace; font-size: 11px; color: #a6adc8; word-break: break-all; margin: 4px 0 8px; }
    </style>
    <script nonce="${nonce}" src="https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.min.js"></script>
</head>
<body>
    <h1><span>\u{1F3AE}</span> Remote Control</h1>

    <!-- STATUS HERO -->
    <div class="hero">
        <div>
            <span class="status-dot ${isEnabled ? "on" : "off"}"></span>
            <span class="status-label">${isEnabled ? "Connected" : "Offline"}</span>
        </div>
        ${isEnabled && displayUrl ? `<div class="url">${displayUrl}</div>` : '<div class="offline-msg">Start Remote Control to get your access URL</div>'}
        ${isEnabled ? `<div class="hero-actions">
            <button class="btn btn-ghost" id="copyBtn">\u{1F4CB} Copy</button>
            <button class="btn btn-ghost" id="qrBtn">\u{1F4F1} QR</button>
            <button class="btn btn-ghost" id="lanToggle">\u{1F3E0} LAN</button>
            <span class="feedback" id="copyFeedback"></span>
        </div>
        <div class="qr-container" id="qrContainer"></div>` : ""}
    </div>

    <!-- POWER TOGGLE -->
    <div class="toggle-row">
        <div class="toggle-switch ${isEnabled ? "on" : ""}" id="mainToggle"></div>
        <div>
            <div class="toggle-label" id="toggleLabel">${isEnabled ? "Remote Control ON" : "Remote Control OFF"}</div>
            <div class="toggle-hint">${isEnabled ? "Tunnel active \u2014 accessible from anywhere" : "Click to start remote access"}</div>
        </div>
        <span class="feedback" id="toggleFeedback"></span>
    </div>

    <!-- TUNNEL CONFIG -->
    <div class="section">
        <div class="section-title">Tunnel</div>
        <div class="radio-group">
            <label class="radio-item">
                <input type="radio" name="tmode" value="quick" ${tunnelMode === "quick" ? "checked" : ""}>
                <div>\u26A1 Quick<div class="radio-desc">Random URL \u2014 no setup needed</div></div>
            </label>
            <label class="radio-item">
                <input type="radio" name="tmode" value="named" ${tunnelMode === "named" ? "checked" : ""}>
                <div>\u{1F512} Named<div class="radio-desc">Your custom domain \u2014 permanent URL</div></div>
            </label>
            <label class="radio-item">
                <input type="radio" name="tmode" value="tailscale" ${tunnelMode === "tailscale" ? "checked" : ""}>
                <div>\u{1F409} Tailscale<div class="radio-desc">Secure private tunnel via Tailnet</div></div>
            </label>
        </div>
        <span class="feedback" id="tunnelFeedback"></span>

        <div id="namedSection" style="display:${tunnelMode === "named" ? "block" : "none"}">
            <div class="hint" style="margin-bottom:6px">Domain (must be on Cloudflare DNS)</div>
            <input class="input" type="text" id="customDomain" placeholder="remote.yourdomain.com" value="${customDomain || ""}" />
            <button class="btn-setup mt12" id="autoSetupBtn">\u{1F680} Auto Setup</button>
            <div class="hint">One-click: install cloudflared \u2192 login \u2192 create tunnel \u2192 route DNS \u2192 start</div>

            <div class="progress-box" id="setupProgress">
                <div class="row"><span class="spinner" id="setupSpinner"></span><span style="font-size:11px" id="setupLabel">Starting...</span></div>
                <div class="progress-bar"><div class="progress-fill" id="setupBar"></div></div>
            </div>
            <div class="result-box" id="setupResult"></div>

            <details>
                <summary>\u2699\uFE0F Advanced</summary>
                <div class="mt8">
                    <div class="hint" style="margin-bottom:4px">Tunnel name</div>
                    <input class="input" type="text" id="tunnelName" placeholder="my-tunnel" value="${tunnelName || ""}" />
                </div>
                <div class="mt12" style="padding:8px;background:rgba(255,255,255,0.03);border-radius:6px;border:1px solid rgba(255,255,255,0.06)">
                    <div class="row" style="justify-content:space-between">
                        <span style="font-size:11px;color:#89b4fa">\u{1F4E1} Cloudflare Status</span>
                        <button class="btn btn-ghost" id="detectBtn" style="padding:3px 8px;font-size:10px">\u{1F504} Check</button>
                    </div>
                    <div id="detectResult" style="margin-top:6px;font-size:11px"></div>
                </div>
                <div class="mt8" style="padding:8px;background:rgba(0,0,0,0.15);border-radius:6px;font-size:10px">
                    <div style="color:#6c7086;margin-bottom:4px">\u{1F4C4} config.yml \u2014 <span id="copyConfigBtn" style="cursor:pointer;color:#89b4fa">\u{1F4CB} Copy</span></div>
                    <pre style="font-family:monospace;color:#a6adc8;margin:0;line-height:1.6;white-space:pre-wrap">tunnel: ${tunnelName || "<tunnel-id>"}
credentials-file: ~/.cloudflared/<tunnel-id>.json

ingress:
  - hostname: ${customDomain || "<domain>"}
    service: http://localhost:3500
  - service: http_status:404</pre>
                </div>
            </details>
        </div>
    </div>

    <!-- LOCAL ACCESS -->
    <div class="section">
        <details id="lanSection">
            <summary class="section-title" style="cursor:pointer;display:inline-block">\u{1F3E0} Local Access</summary>
            <div class="hint mt8">Same WiFi \u2014 no tunnel needed</div>
            <div class="lan-grid">
                <div class="lan-item">
                    <div class="label">\u{1F4BB} Localhost</div>
                    <div class="url">${localUrl}</div>
                    <div class="row">
                        <button class="btn btn-ghost" id="copyLocalBtn" style="font-size:10px;padding:4px 8px">\u{1F4CB}</button>
                        <button class="btn btn-ghost" id="qrLocalBtn" style="font-size:10px;padding:4px 8px">\u{1F4F1}</button>
                    </div>
                    <div class="qr-container" id="qrLocalContainer"></div>
                </div>
                ${lanUrl ? `<div class="lan-item">
                    <div class="label">\u{1F4F6} LAN <span style="color:#a6e3a1">${lanIp}</span></div>
                    <div class="url">${lanUrl}</div>
                    <div class="row">
                        <button class="btn btn-ghost" id="copyLanBtn" style="font-size:10px;padding:4px 8px">\u{1F4CB}</button>
                        <button class="btn btn-ghost" id="qrLanBtn" style="font-size:10px;padding:4px 8px">\u{1F4F1}</button>
                    </div>
                    <div class="qr-container" id="qrLanContainer"></div>
                </div>` : `<div class="lan-item"><div class="label">\u{1F4F6} LAN</div><div class="url" style="color:#f38ba8">No network detected</div></div>`}
            </div>
        </details>
    </div>

    <!-- SECURITY -->
    <div class="section">
        <div class="section-title">\u{1F510} Security</div>
        <div class="hint" style="margin-bottom:8px">Protect dashboard access via tunnel</div>
        <div class="row">
            <input class="input" type="password" id="authKeyInput" placeholder="${hasAuthKey ? "\u2022\u2022\u2022\u2022\u2022\u2022\u2022\u2022" : "Enter access key..."}" style="flex:1" />
            <button class="btn btn-primary" id="saveAuthBtn">Save</button>
            ${hasAuthKey ? '<button class="btn btn-danger" id="clearAuthBtn">\u2715</button>' : ""}
        </div>
        <div class="auth-status">
            <div class="auth-dot ${hasAuthKey ? "on" : "off"}"></div>
            <span style="color:${hasAuthKey ? "#a6e3a1" : "#6c7086"}">${hasAuthKey ? "Protected" : "Open \u2014 no auth required"}</span>
        </div>
        <span class="feedback" id="authFeedback"></span>
    </div>

    <script nonce="${nonce}">
        const vscode = acquireVsCodeApi();
        function send(cmd, data) { vscode.postMessage({ command: cmd, ...data }); }
        function showFeedback(id, text, isError) {
            const fb = document.getElementById(id);
            if (!fb) return;
            fb.textContent = text;
            fb.className = 'feedback show' + (isError ? ' error' : '');
            setTimeout(() => fb.className = 'feedback', 2500);
        }

        // Toggle
        document.getElementById('mainToggle')?.addEventListener('click', () => {
            const t = document.getElementById('mainToggle');
            t.classList.add('loading');
            document.getElementById('toggleFeedback').innerHTML = '<span class="spinner"></span>Switching...';
            document.getElementById('toggleFeedback').classList.add('show');
            send('toggle');
        });

        // Copy URL
        document.getElementById('copyBtn')?.addEventListener('click', () => {
            send('copyUrl');
            showFeedback('copyFeedback', '\u2705 Copied!');
        });

        // QR Code (hero)
        document.getElementById('qrBtn')?.addEventListener('click', () => {
            const c = document.getElementById('qrContainer');
            if (c.classList.contains('show')) { c.classList.remove('show'); return; }
            if (!c.innerHTML) {
                const qr = qrcode(0, 'M'); qr.addData('${tunnel.url}'); qr.make();
                c.innerHTML = qr.createSvgTag(6, 0) + '<div class="hint" style="margin-top:8px">${displayUrl}</div>';
            }
            c.classList.add('show');
        });

        // LAN toggle button (hero)
        document.getElementById('lanToggle')?.addEventListener('click', () => {
            const s = document.getElementById('lanSection');
            if (s) { s.open = !s.open; }
        });

        // Tunnel mode
        document.querySelectorAll('input[name="tmode"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                const mode = e.target.value;
                document.getElementById('namedSection').style.display = mode === 'named' ? 'block' : 'none';
                send('saveTunnelConfig', {
                    mode,
                    name: document.getElementById('tunnelName')?.value?.trim() || '',
                    customDomain: document.getElementById('customDomain')?.value?.trim() || ''
                });
                showFeedback('tunnelFeedback', '\u2705 Saved');
            });
        });

        // Auto-save fields on blur + Enter
        function saveTunnelField() {
            const modeEl = document.querySelector('input[name="tmode"]:checked');
            if (!modeEl) return;
            send('saveTunnelConfig', {
                mode: modeEl.value,
                name: document.getElementById('tunnelName')?.value?.trim() || '',
                customDomain: document.getElementById('customDomain')?.value?.trim() || ''
            });
            showFeedback('tunnelFeedback', '\u2705 Saved');
        }
        document.getElementById('customDomain')?.addEventListener('blur', saveTunnelField);
        document.getElementById('tunnelName')?.addEventListener('blur', saveTunnelField);
        document.getElementById('customDomain')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveTunnelField(); });
        document.getElementById('tunnelName')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') saveTunnelField(); });

        // Auto setup
        document.getElementById('autoSetupBtn')?.addEventListener('click', () => {
            const domain = document.getElementById('customDomain')?.value?.trim();
            if (!domain) { showFeedback('tunnelFeedback', '\u274C Enter a domain first', true); return; }
            const btn = document.getElementById('autoSetupBtn');
            btn.disabled = true; btn.textContent = '\u23F3 Setting up...';
            document.getElementById('setupProgress').style.display = 'block';
            document.getElementById('setupResult').style.display = 'none';
            send('autoSetupTunnel', { domain });
        });

        // Detect status
        document.getElementById('detectBtn')?.addEventListener('click', () => {
            document.getElementById('detectBtn').textContent = '\u23F3'; document.getElementById('detectBtn').disabled = true;
            send('detectTunnel');
        });

        // Copy config
        document.getElementById('copyConfigBtn')?.addEventListener('click', () => {
            const n = document.getElementById('tunnelName')?.value || '<tunnel-id>';
            const d = document.getElementById('customDomain')?.value || '<domain>';
            navigator.clipboard.writeText('tunnel: '+n+'\\ncredentials-file: ~/.cloudflared/<tunnel-id>.json\\n\\ningress:\\n  - hostname: '+d+'\\n    service: http://localhost:3500\\n  - service: http_status:404');
            showFeedback('tunnelFeedback', '\u{1F4CB} Copied!');
        });

        // Local/LAN copy + QR helpers
        function setupLocalBtn(copyId, qrId, containerId, url) {
            document.getElementById(copyId)?.addEventListener('click', () => {
                navigator.clipboard.writeText(url); showFeedback('tunnelFeedback', '\u2705 Copied!');
            });
            document.getElementById(qrId)?.addEventListener('click', () => {
                const c = document.getElementById(containerId);
                if (c.classList.contains('show')) { c.classList.remove('show'); return; }
                if (!c.innerHTML) { const q = qrcode(0,'M'); q.addData(url); q.make(); c.innerHTML = q.createSvgTag(5,0)+'<div class="hint" style="margin-top:6px">'+url+'</div>'; }
                c.classList.add('show');
            });
        }
        setupLocalBtn('copyLocalBtn', 'qrLocalBtn', 'qrLocalContainer', '${localUrl}');
        ${lanUrl ? `setupLocalBtn('copyLanBtn', 'qrLanBtn', 'qrLanContainer', '${lanUrl}');` : ""}

        // Auth
        document.getElementById('saveAuthBtn')?.addEventListener('click', () => {
            const key = document.getElementById('authKeyInput').value.trim();
            if (!key) return;
            send('setAuthKey', { key });
            document.getElementById('authKeyInput').value = '';
            showFeedback('authFeedback', '\u2705 Key saved \u2014 restarting...');
        });
        document.getElementById('clearAuthBtn')?.addEventListener('click', () => {
            send('setAuthKey', { key: '' });
            showFeedback('authFeedback', '\u{1F513} Auth disabled');
        });

        // Messages from extension
        window.addEventListener('message', event => {
            const msg = event.data;
            if (msg.command === 'detectResult') {
                const btn = document.getElementById('detectBtn'); btn.textContent = '\u{1F504} Check'; btn.disabled = false;
                const result = document.getElementById('detectResult');
                if (msg.error) { result.innerHTML = '<span style="color:#f38ba8">\u274C ' + msg.error + '</span>'; return; }
                const dot = (ok) => ok ? '\u{1F7E2}' : '\u{1F534}';
                const tn = document.getElementById('tunnelName')?.value || '';
                const has = (msg.tunnels||[]).some(t => t.name === tn);
                result.innerHTML = [dot(msg.cloudflaredInstalled)+' cloudflared', dot(msg.loggedIn)+' Logged in', dot(has)+' Tunnel "'+tn+'"', dot(msg.configExists)+' config.yml'].join('<br>');
            }
            if (msg.command === 'setupProgress') {
                document.getElementById('setupBar').style.width = Math.round((msg.step/msg.total)*100) + '%';
                document.getElementById('setupLabel').textContent = msg.label;
            }
            if (msg.command === 'setupDone') {
                document.getElementById('setupProgress').style.display = 'none';
                const r = document.getElementById('setupResult'); r.style.display = 'block';
                const btn = document.getElementById('autoSetupBtn'); btn.disabled = false;
                if (msg.error) {
                    r.style.background = 'rgba(243,139,168,0.08)'; r.style.border = '1px solid rgba(243,139,168,0.15)';
                    r.innerHTML = '\u274C ' + msg.error; btn.textContent = '\u{1F680} Retry';
                } else {
                    r.style.background = 'rgba(166,227,161,0.08)'; r.style.border = '1px solid rgba(166,227,161,0.15)';
                    r.innerHTML = '\u2705 Running! <strong>' + msg.url + '</strong>'; btn.textContent = '\u2705 Done';
                }
            }
        });
    </script>
</body>
</html>`;
}
function openSettingsPanel() {
  if (settingsPanel) {
    settingsPanel.reveal();
    settingsPanel.webview.html = getSettingsHTML(settingsPanel.webview);
    return;
  }
  settingsPanel = vscode.window.createWebviewPanel(
    "remoteControlSettings",
    "\u{1F3AE} Remote Control Settings",
    vscode.ViewColumn.One,
    { enableScripts: true, retainContextWhenHidden: true }
  );
  settingsPanel.webview.html = getSettingsHTML(settingsPanel.webview);
  settingsPanel.onDidDispose(() => {
    settingsPanel = null;
  });
  settingsPanel.webview.onDidReceiveMessage(async (msg) => {
    switch (msg.command) {
      case "toggle":
        await handleToggle();
        break;
      case "copyUrl": {
        const url = tunnel.url;
        if (url) {
          vscode.env.clipboard.writeText(url);
          vscode.window.showInformationMessage("URL copied!");
        }
        break;
      }
      case "setTunnel": {
        await globalContext.globalState.update("rc-tunnel-mode", msg.mode || "quick");
        await globalContext.globalState.update("rc-tunnel-name", msg.name || "");
        await globalContext.globalState.update("rc-tunnel-domain", msg.customDomain || "");
        const config = vscode.workspace.getConfiguration("remote-control");
        try {
          await config.update("tunnelMode", msg.mode, vscode.ConfigurationTarget.Global);
        } catch {
        }
        try {
          await config.update("tunnelName", msg.name || "", vscode.ConfigurationTarget.Global);
        } catch {
        }
        try {
          await config.update("customDomain", msg.customDomain || "", vscode.ConfigurationTarget.Global);
        } catch {
        }
        log(`Tunnel config: mode=${msg.mode}, name=${msg.name || ""}, domain=${msg.customDomain || ""}`);
        if (isEnabled) {
          await stopRemote();
          await startRemote();
          refreshSettingsPanel();
          vscode.window.showInformationMessage(`\u2705 Tunnel restarted with mode: ${msg.mode}`);
        } else {
          refreshSettingsPanel();
        }
        break;
      }
      case "saveTunnelConfig": {
        await globalContext.globalState.update("rc-tunnel-mode", msg.mode || "quick");
        await globalContext.globalState.update("rc-tunnel-name", msg.name || "");
        await globalContext.globalState.update("rc-tunnel-domain", msg.customDomain || "");
        const cfg = vscode.workspace.getConfiguration("remote-control");
        try {
          await cfg.update("tunnelMode", msg.mode, vscode.ConfigurationTarget.Global);
        } catch {
        }
        try {
          await cfg.update("tunnelName", msg.name || "", vscode.ConfigurationTarget.Global);
        } catch {
        }
        try {
          await cfg.update("customDomain", msg.customDomain || "", vscode.ConfigurationTarget.Global);
        } catch {
        }
        log(`Tunnel config saved (no restart): mode=${msg.mode}, name=${msg.name || ""}, domain=${msg.customDomain || ""}`);
        break;
      }
      case "detectTunnel": {
        try {
          const res = await fetch(`http://localhost:${proxyManager.proxyPort}/api/tunnel/detect`);
          const data = await res.json();
          settingsPanel?.webview.postMessage({
            command: "detectResult",
            ...data
          });
        } catch {
          settingsPanel?.webview.postMessage({
            command: "detectResult",
            error: "Proxy not running"
          });
        }
        break;
      }
      case "autoSetupTunnel": {
        const domain = msg.domain;
        if (!domain)
          break;
        log(`\u{1F680} Auto-setup starting for domain: ${domain}`);
        await globalContext.globalState.update("rc-tunnel-domain", domain);
        await globalContext.globalState.update("rc-tunnel-mode", "named");
        const preConfig = vscode.workspace.getConfiguration("remote-control");
        try {
          await preConfig.update("customDomain", domain, vscode.ConfigurationTarget.Global);
        } catch {
        }
        try {
          await preConfig.update("tunnelMode", "named", vscode.ConfigurationTarget.Global);
        } catch {
        }
        try {
          const result = await tunnel.autoSetup(domain, proxyManager.proxyPort, (step, total, label) => {
            settingsPanel?.webview.postMessage({
              command: "setupProgress",
              step,
              total,
              label
            });
          });
          await globalContext.globalState.update("rc-tunnel-name", result.tunnelName);
          try {
            await preConfig.update("tunnelName", result.tunnelName, vscode.ConfigurationTarget.Global);
          } catch {
          }
          log(`\u2705 Auto-setup complete: ${result.url}`);
          settingsPanel?.webview.postMessage({
            command: "setupDone",
            url: result.url,
            tunnelName: result.tunnelName
          });
          updateStatusBar();
          refreshSettingsPanel();
        } catch (err) {
          log(`\u274C Auto-setup failed: ${err.message}`);
          settingsPanel?.webview.postMessage({
            command: "setupDone",
            error: err.message
          });
          refreshSettingsPanel();
        }
        break;
      }
      case "setAuthKey": {
        if (msg.key) {
          const hash = crypto.createHash("sha256").update(msg.key).digest("hex");
          await globalContext.globalState.update("rc-auth-key", hash);
          log("\u{1F510} Auth key set (SHA-256 hashed)");
        } else {
          await globalContext.globalState.update("rc-auth-key", void 0);
          log("\u{1F513} Auth key cleared");
        }
        if (isEnabled) {
          proxyManager.authKey = globalContext.globalState.get("rc-auth-key") || "";
          await proxyManager.restart();
          log("Proxy restarted with new auth config");
        }
        refreshSettingsPanel();
        break;
      }
    }
  });
}
function refreshSettingsPanel() {
  if (settingsPanel) {
    settingsPanel.webview.html = getSettingsHTML(settingsPanel.webview);
  }
}
async function deactivate() {
  log("Deactivating Remote Control...");
  tunnel?.stop();
  proxyManager?.stop();
  statusBarItem?.dispose();
  outputChannel?.dispose();
}
// Annotate the CommonJS export names for ESM import in node:
0 && (module.exports = {
  activate,
  deactivate
});
//# sourceMappingURL=extension.js.map
