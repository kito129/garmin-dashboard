import { route } from "@/app/api/_lib/http";
import { backupDatabase, backupDir, listBackups } from "@/lib/backup";
import { getDb } from "@/lib/db";

const toJson = ({ name, bytes, createdAt }: { name: string; bytes: number; createdAt: number }) => ({
  name,
  bytes,
  createdAt,
});

export const GET = route(async () => {
  const dir = backupDir();
  return Response.json({ dir, backups: listBackups(dir).map(toJson) });
});

export const POST = route(async () => {
  try {
    return Response.json(toJson(await backupDatabase(getDb(), backupDir())), { status: 201 });
  } catch (error) {
    return Response.json(
      {
        error: error instanceof Error ? error.message : String(error),
        hint: "Check that the backup folder exists and is writable by the app (BACKUP_DIR, default: backups inside the data folder).",
      },
      { status: 500 },
    );
  }
});
