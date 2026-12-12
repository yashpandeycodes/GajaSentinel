import { execSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { config as loadDotenv } from "dotenv";

const rootDir = process.cwd();
const envLocalPath = path.join(rootDir, ".env.local");
const envPath = path.join(rootDir, ".env");

if (fs.existsSync(envLocalPath)) {
  loadDotenv({ path: envLocalPath, override: false });
}
if (fs.existsSync(envPath)) {
  loadDotenv({ path: envPath, override: false });
}

const childEnv = { ...process.env };
if (
  !childEnv.AUTH_PROVIDER_MODE &&
  (childEnv.AUTH_JWT_SECRET?.trim() || childEnv.JWT_SECRET?.trim())
) {
  childEnv.AUTH_PROVIDER_MODE = "hmac";
}

const isWin = process.platform === "win32";
const npxBin = isWin ? "npx.cmd" : "npx";

const children = [];
let shuttingDown = false;

function pipeLines(stream, label, writeFn) {
  let buffer = "";
  stream.on("data", (chunk) => {
    buffer += chunk.toString();
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop() ?? "";
    for (const line of lines) {
      if (line.length > 0) {
        writeFn(`[${label}] ${line}\n`);
      }
    }
  });
  stream.on("end", () => {
    if (buffer.length > 0) {
      writeFn(`[${label}] ${buffer}\n`);
    }
  });
}

function stopChild(child) {
  if (!child.pid) return;
  try {
    if (isWin) {
      execSync(`taskkill /PID ${child.pid} /T /F`, { stdio: "ignore" });
    } else {
      child.kill("SIGTERM");
    }
  } catch {
    // ignore already exited child
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  for (const child of children) {
    stopChild(child);
  }
  process.exit(exitCode);
}

function startService(label, args) {
  const child = spawn(npxBin, args, {
    cwd: rootDir,
    env: childEnv,
    stdio: ["inherit", "pipe", "pipe"],
    shell: isWin,
  });

  children.push(child);
  if (child.stdout) pipeLines(child.stdout, label, (s) => process.stdout.write(s));
  if (child.stderr) pipeLines(child.stderr, label, (s) => process.stderr.write(s));

  child.on("exit", (code) => {
    if (!shuttingDown) {
      console.error(`[dev-all] ${label} exited with code ${code ?? 0}; stopping all services.`);
      shutdown(code ?? 1);
    }
  });
}

process.on("SIGINT", () => shutdown(0));
process.on("SIGTERM", () => shutdown(0));

console.log(
  `[dev-all] Starting Next.js (:3000) and Member 3 Realtime Server (:${childEnv.REALTIME_PORT ?? 4000}, auth=${childEnv.AUTH_PROVIDER_MODE ?? "mock"})`,
);

startService("web", ["next", "dev"]);
startService("realtime", ["tsx", "watch", "src/server.ts"]);
