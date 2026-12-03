import { spawnSync } from "node:child_process";
import {
  appendFile,
  mkdir,
  mkdtemp,
  realpath,
  writeFile,
} from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, isAbsolute, join, relative, sep } from "node:path";

const e = process.env;
const checks = /^(?:[a-z][a-z0-9-]{0,45})(?:,[a-z][a-z0-9-]{0,45})*$/u;
const runId = /^[a-f0-9-]{36}$/u;
const statuses = ["passed", "failed", "timeout", "error", "skipped"];
const output = (name, value) =>
  appendFile(e.GITHUB_OUTPUT, `${name}=${value}\n`);

try {
  if (
    !/^\d+\.\d+\.\d+$/u.test(e.SW_VERSION) ||
    !checks.test(e.SW_CHECKS) ||
    (e.SW_MANDATORY && !checks.test(e.SW_MANDATORY)) ||
    isAbsolute(e.SW_DIRECTORY) ||
    e.SW_DIRECTORY.split(/[\\/]/u).includes("..")
  ) {
    throw new Error("Invalid action inputs");
  }
  const workspace = await realpath(e.GITHUB_WORKSPACE);
  const project = await realpath(join(workspace, e.SW_DIRECTORY));
  const difference = relative(workspace, project);
  if (
    difference === ".." ||
    difference.startsWith(`..${sep}`) ||
    isAbsolute(difference)
  )
    throw new Error("Project is outside the workspace");
  const directory = await mkdtemp(join(e.RUNNER_TEMP, "shipwitness-action-"));
  const npm =
    process.platform === "win32"
      ? join(dirname(process.execPath), "node_modules/npm/bin/npm-cli.js")
      : join(
          dirname(process.execPath),
          "../lib/node_modules/npm/bin/npm-cli.js",
        );
  const packageSpec = `shipwitness@${e.SW_VERSION}`;
  const install = spawnSync(
    process.execPath,
    [
      npm,
      "install",
      "--prefix",
      directory,
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--registry",
      "https://registry.npmjs.org/",
      packageSpec,
    ],
    { stdio: "inherit", cwd: directory, timeout: 120_000 },
  );
  if (install.status !== 0)
    throw new Error("Cannot install the pinned npm release");
  const cli = join(directory, "node_modules", "shipwitness", "dist", "cli.js");
  const args = [cli, "-C", project, "verify", "--only", e.SW_CHECKS, "--ci"];
  if (e.SW_MANDATORY) args.push("--mandatory", e.SW_MANDATORY);
  if (e.SW_CONFIG) args.push("--config", e.SW_CONFIG);
  if (e.SW_APPROVE === "true") args.push("--approve");
  if (e.SW_NETWORK === "true") args.push("--allow-network");
  if (e.SW_DOCKER === "true") args.push("--docker");
  if (e.SW_DOCKER_INSTALL === "true") args.push("--docker-install");
  const verification = spawnSync(process.execPath, args, {
    encoding: "utf8",
    cwd: directory,
    timeout: 900_000,
    maxBuffer: 4_000_000,
  });
  if (verification.status !== 0 && verification.status !== 1)
    throw new Error("The CLI could not produce a verification run");
  const report = JSON.parse(verification.stdout);
  if (!runId.test(report.id)) throw new Error("Invalid run ID");
  const safeResults = report.results.map(({ id, status, durationMs }) => {
    if (
      !checks.test(id) ||
      !statuses.includes(status) ||
      !Number.isSafeInteger(durationMs)
    )
      throw new Error("Invalid check metadata");
    return { id, status, durationMs };
  });
  const status = verification.status === 0 ? "passed" : "failed";
  const artifact = join(directory, "evidence");
  await mkdir(artifact);
  const safe =
    JSON.stringify(
      { id: report.id, version: e.SW_VERSION, status, results: safeResults },
      null,
      2,
    ) + "\n";
  await writeFile(join(artifact, "shipwitness-report.json"), safe);
  await writeFile(
    join(artifact, "SHA256SUMS"),
    `${createHash("sha256").update(safe).digest("hex")}  shipwitness-report.json\n`,
  );
  await output("status", status);
  await output("run-id", report.id);
  await output("artifact-path", artifact);
  await appendFile(
    e.GITHUB_STEP_SUMMARY,
    [
      "## ShipWitness Verification",
      "",
      `Result **${status}** · Run \`${report.id}\``,
      "",
      "| Check | Status | Duration |",
      "| --- | --- | ---: |",
      ...safeResults.map(
        (entry) => `| ${entry.id} | ${entry.status} | ${entry.durationMs} ms |`,
      ),
      "",
    ].join("\n"),
  );
  if (status === "failed" && e.SW_CONTINUE !== "true") process.exitCode = 1;
} catch {
  console.error(
    "::error::ShipWitness did not produce a usable report. Check the Action inputs, npm access, and project path.",
  );
  await output("status", "error");
  process.exitCode = 2;
}
