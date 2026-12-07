import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import nextEnv from "@next/env";

nextEnv.loadEnvConfig(process.cwd());
const python = resolve("ml-service", ".venv", process.platform === "win32" ? "Scripts/python.exe" : "bin/python");
if (!existsSync(python)) throw new Error(`Environnement Python absent : ${python}`);
if (!process.env.ML_INTERNAL_API_KEY?.trim()) throw new Error("ML_INTERNAL_API_KEY absente de .env");

const child = spawn(python, ["-m", "uvicorn", "main:app", "--host", process.env.ML_HOST || "127.0.0.1", "--port", process.env.ML_PORT || "8000", "--log-level", "info"], {
  cwd: resolve("ml-service", "app"), env: process.env, stdio: "inherit",
});
child.on("exit", code => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => child.kill(signal));
