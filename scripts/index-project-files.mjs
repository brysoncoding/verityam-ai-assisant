import { GetObjectCommand } from "@aws-sdk/client-s3";
import { Pool } from "pg";
import { bucket, objectStorage } from "../app/lib/project-storage.ts";

if (!process.env.DATABASE_URL || !objectStorage) throw new Error("Configure the database and project file storage first.");
const database = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
try {
  const { rows } = await database.query(`SELECT owner_id, project_id, id, object_key, byte_length FROM echo_project_file
    WHERE ready AND indexed_at IS NULL AND (index_attempted_at IS NULL OR index_attempted_at < now() - interval '5 minutes')
    ORDER BY index_attempted_at NULLS FIRST, created_at, id LIMIT 20`);
  let failed = 0;
  for (const file of rows) {
    const key = [file.owner_id, file.project_id, file.id];
    try {
      const { Body, ContentLength } = await objectStorage.send(new GetObjectCommand({ Bucket: bucket, Key: file.object_key }),
        { abortSignal: AbortSignal.timeout(10_000) });
      if (!Body || ContentLength !== file.byte_length) { Body?.destroy?.(); throw new Error("Unexpected object size"); }
      const body = await Body.transformToByteArray();
      if (body.byteLength !== file.byte_length) throw new Error("Unexpected object size");
      const text = new TextDecoder("utf-8", { fatal: true }).decode(body);
      const chunks = [];
      for (let offset = 0; offset < text.length; offset += 1600) {
        const chunk = text.slice(offset, offset + 1800).toWellFormed().trim();
        if (chunk) chunks.push(chunk);
      }
      // The update and chunk inserts commit together. Concurrent workers or a file deletion can win safely.
      await database.query(`WITH indexed AS (
        UPDATE echo_project_file SET indexed_at = now()
        WHERE owner_id = $1 AND project_id = $2 AND id = $3 AND object_key = $4 AND ready AND indexed_at IS NULL
        RETURNING owner_id, project_id, id
      ) INSERT INTO echo_project_file_chunk (owner_id, project_id, file_id, position, content)
      SELECT owner_id, project_id, id, part.ordinality - 1, part.content
      FROM indexed CROSS JOIN unnest($5::text[]) WITH ORDINALITY AS part(content, ordinality)`, [...key, file.object_key, chunks]);
    } catch {
      failed++;
      await database.query(`UPDATE echo_project_file SET index_attempted_at = now()
        WHERE owner_id = $1 AND project_id = $2 AND id = $3 AND object_key = $4 AND indexed_at IS NULL`, [...key, file.object_key]);
    }
  }
  if (failed) throw new Error(`${failed} project files could not be indexed; their records remain pending.`);
} finally {
  await database.end();
}
