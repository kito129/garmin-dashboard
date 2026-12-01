import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { GET, POST } from "./route";

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "rrc-backup-route-"));
  vi.stubEnv("DATA_DIR", dir);
  vi.stubEnv("BACKUP_DIR", path.join(dir, "backups"));
});

afterAll(() => {
  vi.unstubAllEnvs();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("/api/backup", () => {
  it("lists nothing before the first backup", async () => {
    const res = await GET(new Request("http://x/api/backup"), {} as never);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ dir: path.join(dir, "backups"), backups: [] });
  });

  it("takes a backup on POST and lists it afterwards", async () => {
    const res = await POST(new Request("http://x/api/backup", { method: "POST" }), {} as never);
    const created = await res.json();

    expect(res.status).toBe(201);
    expect(created.name).toMatch(/^garmin-\d{8}-\d{6}\.db$/);
    expect(created.bytes).toBeGreaterThan(0);
    expect(fs.existsSync(path.join(dir, "backups", created.name))).toBe(true);

    const listed = await (await GET(new Request("http://x/api/backup"), {} as never)).json();
    expect(listed.backups.map((b: { name: string }) => b.name)).toEqual([created.name]);
  });

  it("explains what to check when the backup folder cannot be written", async () => {
    const blocker = path.join(dir, "blocker");
    fs.writeFileSync(blocker, "a file, not a folder");
    vi.stubEnv("BACKUP_DIR", path.join(blocker, "backups"));

    const res = await POST(new Request("http://x/api/backup", { method: "POST" }), {} as never);
    const body = await res.json();

    expect(res.status).toBe(500);
    expect(body.error).toMatch(/ENOTDIR/);
    expect(body.hint).toMatch(/writable/);
  });
});
