// files.test.ts
//
// Exercises file rows against the real database: a file is attached to the
// chat it was uploaded to, or to no chat at all, and is deleted only once
// nothing names it.

import * as assert from "node:assert/strict";
import { after, beforeEach, describe, it } from "node:test";
import { make_db_services, FileStatus } from "db";
import { make_test_pool, reset_db } from "./harness.js";
import { make_chat, make_file, make_project, make_user } from "./common.js";
import { DocumentAuthor } from "common";

const pool = make_test_pool();
const db = make_db_services(pool);

beforeEach(async () => {
  await reset_db(pool);
});
after(async () => {
  await db.close();
});

// The chats a file is attached to, read straight from the junction.
async function attached_to(file_id: string): Promise<string[]> {
  const result = await pool.query(
    "SELECT chat_id FROM chat_files WHERE file_id = $1", [file_id]);
  return result.rows.map((row) => row.chat_id);
}

function create(user_id: string, chat_id: string | null, checksum: string) {
  return db.file_db.create_file_if_absent(
    crypto.randomUUID(), user_id, chat_id, "f.txt", "text/plain", 4, checksum,
    "local", `test/${crypto.randomUUID()}`, FileStatus.UPLOADED);
}

describe("get_user_file", () => {
  it("finds the user's file whether or not it is in a chat, and nobody else's", async () => {
    const owner = await make_user(pool, "file-owner");
    const other = await make_user(pool, "file-other");
    const chat_id = await make_chat(pool, owner);
    const attached = await create(owner, chat_id, "d".repeat(64));
    const loose = await create(owner, null, "e".repeat(64));

    assert.equal((await db.file_db.get_user_file(attached.file.id, owner))?.id, attached.file.id);
    assert.equal((await db.file_db.get_user_file(loose.file.id, owner))?.id, loose.file.id);
    assert.equal(await db.file_db.get_user_file(loose.file.id, other), null);
    assert.equal(await db.file_db.get_user_file(crypto.randomUUID(), owner), null);
  });
});

describe("create_file_if_absent", () => {
  it("attaches the file to the chat it was given", async () => {
    const user_id = await make_user(pool, "uploader");
    const chat_id = await make_chat(pool, user_id);

    const { file, created } = await create(user_id, chat_id, "a".repeat(64));

    assert.equal(created, true);
    assert.deepEqual(await attached_to(file.id), [chat_id]);
  });

  it("attaches a file given no chat to nothing", async () => {
    const user_id = await make_user(pool, "versioner");

    const { file, created } = await create(user_id, null, "b".repeat(64));

    assert.equal(created, true);
    assert.deepEqual(await attached_to(file.id), []);
  });

  it("hands back the user's existing file for the same content, attaching it to the chat given", async () => {
    const user_id = await make_user(pool, "repeater");
    const chat_id = await make_chat(pool, user_id);
    const first = await create(user_id, null, "c".repeat(64));

    const again = await create(user_id, chat_id, "c".repeat(64));

    assert.equal(again.created, false);
    assert.equal(again.file.id, first.file.id);
    assert.deepEqual(await attached_to(first.file.id), [chat_id]);
  });
});

// Whether a file row is still there.
async function file_exists(file_id: string): Promise<boolean> {
  const result = await pool.query("SELECT 1 FROM files WHERE id = $1", [file_id]);
  return result.rows.length === 1;
}

describe("delete_unnamed_files", () => {
  it("deletes the files nothing names and returns their rows", async () => {
    const user_id = await make_user(pool, "unnamed-owner");
    const first = await make_file(pool, user_id);
    const second = await make_file(pool, user_id);

    const deleted = await db.file_db.delete_unnamed_files([first, second], user_id);

    assert.deepEqual(deleted.map((file) => file.id).sort(), [first, second].sort());
    assert.deepEqual(
      deleted.map((file) => file.storage_key).sort(), [`test/${first}`, `test/${second}`].sort());
    assert.equal(await file_exists(first), false);
    assert.equal(await file_exists(second), false);
  });

  it("keeps a file that a document version, chat, chat message or project names", async () => {
    const user_id = await make_user(pool, "named-owner");
    const chat_id = await make_chat(pool, user_id);
    const of_version = await make_file(pool, user_id);
    const of_chat = await make_file(pool, user_id);
    const of_message = await make_file(pool, user_id);
    const of_project = await make_file(pool, user_id);
    const record = await db.document_db.create_document(user_id, null, [DocumentAuthor.USER]);
    await db.document_db.add_version(
      record.id, user_id, 0, of_version, DocumentAuthor.USER, "body");
    await pool.query(
      "INSERT INTO chat_files (chat_id, file_id) VALUES ($1, $2)", [chat_id, of_chat]);
    const message = await pool.query(
      `INSERT INTO chat_messages (chat_id, role, content) VALUES ($1, 'user', 'msg') RETURNING id`,
      [chat_id]);
    await pool.query(
      "INSERT INTO chat_message_files (message_id, file_id) VALUES ($1, $2)",
      [message.rows[0].id, of_message]);
    await pool.query(
      "INSERT INTO project_files (project_id, file_id) VALUES ($1, $2)",
      [await make_project(pool, user_id), of_project]);
    const named = [of_version, of_chat, of_message, of_project];

    assert.deepEqual(await db.file_db.delete_unnamed_files(named, user_id), []);

    for (const file_id of named) assert.equal(await file_exists(file_id), true);
  });

  it("keeps another user's file, and does nothing when given no files", async () => {
    const owner = await make_user(pool, "unnamed-keeper");
    const other = await make_user(pool, "unnamed-other");
    const file_id = await make_file(pool, owner);

    assert.deepEqual(await db.file_db.delete_unnamed_files([file_id], other), []);
    assert.deepEqual(await db.file_db.delete_unnamed_files([], owner), []);

    assert.equal(await file_exists(file_id), true);
  });
});
