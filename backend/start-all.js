import { spawn } from "child_process";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const GATEWAY_PORT = String(process.env.PORT || 8000);
const AUTH_PORT = String(process.env.AUTH_PORT || 8001);
const CHAT_PORT = String(process.env.CHAT_PORT || 8002);
const AGENT_PORT = String(process.env.AGENT_PORT || 8003);

const services = [
  {
    name: "auth",
    cwd: path.join(__dirname, "services", "auth"),
    env: {
      ...process.env,
      PORT: AUTH_PORT,
    },
  },
  {
    name: "chat",
    cwd: path.join(__dirname, "services", "chat"),
    env: {
      ...process.env,
      PORT: CHAT_PORT,
    },
  },
  {
    name: "agent",
    cwd: path.join(__dirname, "services", "agent"),
    env: {
      ...process.env,
      PORT: AGENT_PORT,
      CHAT_SERVICE: `http://localhost:${CHAT_PORT}`,
    },
  },
  {
    name: "gateway",
    cwd: path.join(__dirname, "gateway"),
    env: {
      ...process.env,
      PORT: GATEWAY_PORT,
      AUTH_SERVICE_URL: `http://localhost:${AUTH_PORT}`,
      CHAT_SERVICE_URL: `http://localhost:${CHAT_PORT}`,
      AGENT_SERVICE_URL: `http://localhost:${AGENT_PORT}`,
    },
  },
];

const children = new Map();
let shuttingDown = false;

function startService(svc) {
  if (shuttingDown) return;

  const child = spawn(process.execPath, ["index.js"], {
    cwd: svc.cwd,
    env: svc.env,
    stdio: ["ignore", "pipe", "pipe"],
  });

  children.set(svc.name, child);

  child.stdout.on("data", (data) => {
    const lines = data.toString().split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      console.log(`[${svc.name}] ${line}`);
    }
  });

  child.stderr.on("data", (data) => {
    const lines = data.toString().split(/\r?\n/).filter(Boolean);
    for (const line of lines) {
      console.error(`[${svc.name}] ${line}`);
    }
  });

  child.on("exit", (code, signal) => {
    children.delete(svc.name);
    if (!shuttingDown) {
      console.error(`[${svc.name}] exited (code=${code}, signal=${signal}). Restarting in 2s...`);
      setTimeout(() => startService(svc), 2000);
    }
  });
}

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}. Stopping all backend services...`);
  for (const [, child] of children) {
    child.kill("SIGTERM");
  }
  setTimeout(() => process.exit(0), 500);
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

console.log(`Starting MatAi backend services (Gateway on port ${GATEWAY_PORT})...`);
for (const svc of services) {
  startService(svc);
}
