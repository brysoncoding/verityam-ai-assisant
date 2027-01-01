import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import { Pool } from "pg";
import { bucket, objectStorage } from "../app/lib/project-storage.ts";

if (!process.env.DATABASE_URL || !objectStorage) throw new Error("Configure the database and project file storage first.");
const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
try {
  // Expire abandoned reservations without interrupting an upload holding the row lock.
  await pool.query(`WITH expired AS (
    SELECT owner_id, project_id, id FROM echo_project_file WHERE NOT ready AND created_at < now() - interval '1 day'
    ORDER BY created_at LIMIT 100 FOR UPDATE SKIP LOCKED
  ) DELETE FROM echo_project_file USING expired WHERE
    (echo_project_file.owner_id, echo_project_file.project_id, echo_project_file.id) = (expired.owner_id, expired.project_id, expired.id)`);

  const connection = await pool.connect();
  try {
    for (let i = 0; i < 100; i++) {
      await connection.query("BEGIN");
      const { rows: [job] } = await connection.query(`SELECT object_key FROM echo_object_cleanup
        WHERE queued_at < now() - interval '1 minute' AND object_key LIKE 'echo/project-files/%'
        ORDER BY queued_at LIMIT 1 FOR UPDATE SKIP LOCKED`);
      if (job) {
        await objectStorage.send(new DeleteObjectCommand({ Bucket: bucket, Key: job.object_key }),
          { abortSignal: AbortSignal.timeout(10_000) });
        await connection.query("DELETE FROM echo_object_cleanup WHERE object_key = $1", [job.object_key]);
      }
      await connection.query("COMMIT");
      if (!job) break;
    }
  } finally {
    try { await connection.query("ROLLBACK"); } finally { connection.release(); }
  }
} finally {
  await pool.end();
}
