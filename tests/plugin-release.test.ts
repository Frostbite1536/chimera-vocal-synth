import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// A plugin release's manifest.json and SHA256SUMS (crates/chimera-plugin/release.ts) cover every
// system's archive that publish.sh attaches.
test("a plugin release's manifest and checksums cover every system", () => {
  const plugin = join(import.meta.dir, "../crates/chimera-plugin");
  const attached = [...new Set(readFileSync(join(plugin, "publish.sh"), "utf8").match(/CHIMERA-[a-z]+\.(?:zip|tar\.gz)/g))];
  expect(attached.sort()).toEqual(["CHIMERA-linux.tar.gz", "CHIMERA-macos.zip", "CHIMERA-windows.zip"]);
  const dir = mkdtempSync(join(tmpdir(), "chimera-release-"));
  try {
    for (const file of attached) writeFileSync(join(dir, file), file);
    const run = Bun.spawnSync([process.execPath, join(plugin, "release.ts"), dir, "--base", "https://example.test"]);
    expect(run.exitCode).toBe(0);
    const { platforms } = JSON.parse(readFileSync(join(dir, "manifest.json"), "utf8"));
    const sums = readFileSync(join(dir, "SHA256SUMS"), "utf8");
    for (const file of attached) {
      const sha256 = new Bun.CryptoHasher("sha256").update(file).digest("hex");
      expect(sums).toContain(`${sha256}  ${file}\n`);
      expect(platforms[file.split(/[-.]/)[1]!]).toMatchObject({ url: `https://example.test/${file}`, sha256 });
    }
    expect(platforms.windows.bundles.map((b: { install: string }) => b.install)).toEqual(["%CommonProgramFiles%\\CLAP", "%CommonProgramFiles%\\VST3"]);
  } finally {
    rmSync(dir, { recursive: true });
  }
});
