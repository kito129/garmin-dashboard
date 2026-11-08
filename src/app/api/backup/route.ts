import { backupDatabase, backupDir, listBackups } from "@/lib/backup";
import { getDb } from "@/lib/db";

const toJson = ({ name, bytes, createdAt }: { name: string; bytes: number; createdAt: number }) => ({
  name,
  bytes,
  createdAt,
});

export async function GET() {
  const dir = backupDir();
  return Response.json({ dir, backups: listBackups(dir).map(toJson) });
}

export async function POST() {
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
}
