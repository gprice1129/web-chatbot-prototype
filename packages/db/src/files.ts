export { FileDbService };

import assert from "node:assert";
import type { Executor } from "./transaction.js";
import type { File, FileStatus } from "./types.js";

class FileDbService {
  private _exec: Executor;
  constructor(exec: Executor) {
    this._exec = exec;
  }

  // A null chat attaches the file to nothing: a document's version is a file
  // that belongs to no chat.
  async create_file_if_absent(
    file_id: string,
    user_id: string,
    chat_id: string | null,
    original_filename: string | null,
    mime_type: string,
    // TODO:[db] size_bytes is string on read and number on write
    size_bytes: number,
    checksum_sha256: string,
    storage_backend: string,
    storage_key: string,
    status: FileStatus,
    metadata: Record<string, unknown> = {},
  ): Promise<{ file: File; created: boolean }> {
    // Single CTE so the file insert, the dedup fallback, and the chat_files
    // attachment all land atomically.
    const result = await this._exec.query(
      `WITH ins AS (
         INSERT INTO files (id, user_id, original_filename, mime_type, size_bytes,
                            checksum_sha256, storage_backend, storage_key, status,
                            metadata)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $11)
         ON CONFLICT (user_id, checksum_sha256) WHERE checksum_sha256 IS NOT NULL
           DO NOTHING
         RETURNING *, true AS created
       ),
       existing AS (
         SELECT *, false AS created FROM files
          WHERE user_id = $2 AND checksum_sha256 = $6
            AND NOT EXISTS (SELECT 1 FROM ins)
       ),
       combined AS (
         SELECT * FROM ins UNION ALL SELECT * FROM existing
       ),
       linked AS (
         INSERT INTO chat_files (chat_id, file_id)
         SELECT $10::uuid, id FROM combined
         WHERE $10::uuid IS NOT NULL
         ON CONFLICT DO NOTHING
       )
       SELECT * FROM combined`,
      [file_id, user_id, original_filename, mime_type, size_bytes,
       checksum_sha256, storage_backend, storage_key, status, chat_id,
       metadata]);
    assert(result.rows.length === 1);
    const { created, ...file } = result.rows[0];
    return { file: file as File, created };
  }

  async update_file_status(
    file_id: string,
    status: FileStatus,
    parse_error: string | null = null
  ): Promise<void> {
    await this._exec.query(
      "UPDATE files SET status = $2, parse_error = $3 WHERE id = $1",
      [file_id, status, parse_error]);
  }

  async get_chat_files(chat_id: string, user_id: string): Promise<File[]> {
    const result = await this._exec.query(
      `SELECT f.*
       FROM files f
       JOIN chat_files cf ON cf.file_id = f.id
       WHERE cf.chat_id = $1 AND f.user_id = $2
       ORDER BY f.created_at DESC`,
      [chat_id, user_id]);
    return result.rows;
  }

  // The user's file whatever it is attached to, or nothing. A document's
  // version is a file in no chat, so it is found this way.
  async get_user_file(file_id: string, user_id: string): Promise<File | null> {
    const result = await this._exec.query(
      "SELECT * FROM files WHERE id = $1 AND user_id = $2",
      [file_id, user_id]);
    assert(result.rows.length <= 1);
    if (result.rows.length === 0) return null;
    return result.rows[0];
  }

  async get_file_by_id(
    file_id: string, chat_id: string, user_id: string
  ): Promise<File | null> {
    const files = await this.get_files_by_ids([file_id], chat_id, user_id);
    assert(files.length <= 1);
    return files[0] ?? null;
  }

  async get_files_by_ids(
    file_ids: string[], chat_id: string, user_id: string
  ): Promise<File[]> {
    if (file_ids.length === 0) return [];
    const result = await this._exec.query(
      `SELECT f.* FROM files f
         JOIN chat_files cf ON cf.file_id = f.id
        WHERE f.id = ANY($1::uuid[])
          AND cf.chat_id = $2
          AND f.user_id = $3`,
      [file_ids, chat_id, user_id]);
    return result.rows;
  }

  // Deletes those of the user's files that nothing names: no document
  // version, chat, chat message or project. Returns the rows deleted, whose
  // stored bytes are the caller's to remove.
  async delete_unnamed_files(file_ids: string[], user_id: string): Promise<File[]> {
    if (file_ids.length === 0) return [];
    const result = await this._exec.query(
      `DELETE FROM files f
        WHERE f.id = ANY($1::uuid[]) AND f.user_id = $2
          AND NOT EXISTS (SELECT 1 FROM document_versions WHERE file_id = f.id)
          AND NOT EXISTS (SELECT 1 FROM chat_files WHERE file_id = f.id)
          AND NOT EXISTS (SELECT 1 FROM chat_message_files WHERE file_id = f.id)
          AND NOT EXISTS (SELECT 1 FROM project_files WHERE file_id = f.id)
        RETURNING f.*`,
      [file_ids, user_id]);
    return result.rows;
  }
}
