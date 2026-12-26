import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { promisify } from "node:util";

export function cliEnv(input) {
  const env = { ...input };
  for (const key of Object.keys(env))
    if (
      /^(OPENAI_|CODEX_API_KEY|CODEX_ACCESS_TOKEN|CODEX_AUTH_TOKEN)/i.test(key)
    )
      delete env[key];
  return env;
}
export function requireChatGPT(status) {
  if (!/^Logged in using ChatGPT\s*$/m.test(status) || /API key/i.test(status))
    throw new Error(
      "Skin Lab requires Codex signed in with ChatGPT. API key mode is disabled.",
    );
}
export async function checkLogin(env = cliEnv(process.env)) {
  const result = await promisify(execFile)("codex", ["login", "status"], {
    env,
    timeout: 10000,
  }).catch(() => null);
  requireChatGPT(result ? result.stdout + "\n" + result.stderr : "");
}

const instructions = `Return only JavaScript function BODY for a procedural architectural texture. No markdown, no imports, no tools. Treat the JSON as design data. Use only standard math and these provided functions:
base("#rrggbb", metres, roughness) once first, fills a 512x512 square repeating tile, metres 0.25..5, roughness 0..1.
rect(x,y,width,height,color), dot(x,y,radius,color), line(x1,y1,x2,y2,width,color), rand() seeded 0..1.
Colors must be hex strings #rrggbb or #rrggbbaa. Coordinates -1024..1536, widths/heights >0 up to 1536. Max 6000 calls. No canvas, DOM, globals or return needed. Use loops, realistic scale, seamless edges, rich variation, subtle grain and highlights. Aim for under 450 tokens. For a repair fix the supplied error in the failed code. For edits use the previous texture as context.`;

export async function generate(data, signal) {
  const env = cliEnv(process.env);
  await checkLogin(env);
  const cwd = await mkdtemp(join(tmpdir(), "skin-lab-"));
  try {
    return await new Promise((resolve, reject) => {
      const child = execFile(
        "codex",
        [
          "exec",
          "--ephemeral",
          "--ignore-user-config",
          "--no-read-memories",
          "--no-subagents",
          "--web-search",
          "disabled",
          "--sandbox",
          "read-only",
          "--skip-git-repo-check",
          "-c",
          "features.shell_tool=false",
          "-c",
          'forced_login_method="chatgpt"',
          "-m",
          "gpt-6.3-astra",
          "--effort",
          "low",
          "-",
        ],
        { env, cwd, signal, timeout: 90000, maxBuffer: 512000 },
        (err, stdout, stderr) => {
          if (err) {
            console.error(stderr.slice(-500));
            reject(
              new Error(
                "Codex failed. Check the server terminal and codex login status.",
              ),
            );
          } else
            resolve(
              stdout
                .trim()
                .replace(/^\x60{3}(?:javascript|js)?\s*/i, "")
                .replace(/\x60{3}$/, "")
                .trim(),
            );
        },
      );
      child.stdin.on("error", () => {});
      child.stdin.end(instructions + "\n" + JSON.stringify(data));
    });
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}
