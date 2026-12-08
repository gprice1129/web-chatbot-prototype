// documents.test.ts
//
// Exercises document rows against the real database: ownership, the head
// pointer at rest, attachment to chats, and the pruning of old versions.

import * as assert from "node:assert/strict";
import { after, beforeEach, describe, it } from "node:test";
import { make_db_services } from "db";
import { DocumentAuthor } from "common";
import { make_test_pool, reset_db } from "./harness.js";
import { make_chat, make_file, make_user } from "./common.js";

const pool = make_test_pool();
const db = make_db_services(pool);

beforeEach(async () => {
  await reset_db(pool);
});
after(async () => {
  await db.close();
});

const BOTH = [DocumentAuthor.USER, DocumentAuthor.ASSISTANT];

describe("create_document", () => {
  it("starts a document at revision 0 with the template and writers given", async () => {
    const user_id = await make_user(pool, "creator");

    const record = await db.document_db.create_document(user_id, "irb-protocol", BOTH);

    assert.equal(record.user_id, user_id);
    assert.equal(record.template_id, "irb-protocol");
    assert.deepEqual(record.writable_by, BOTH);
    assert.equal(record.revision, 0);
  });

  it("accepts a document with no template that nobody writes", async () => {
    const user_id = await make_user(pool, "uploader");

    const record = await db.document_db.create_document(user_id, null, []);

    assert.equal(record.template_id, null);
    assert.deepEqual(record.writable_by, []);
  });

  it("refuses a writer the schema does not know", async () => {
    const user_id = await make_user(pool, "strict");

    await assert.rejects(
      () => db.document_db.create_document(user_id, null, ["system" as DocumentAuthor]),
      /writable_by/);
  });
});

describe("get_document_by_id", () => {
  it("returns the user's document and not another user's", async () => {
    const owner = await make_user(pool, "owner");
    const other = await make_user(pool, "other");
    const created = await db.document_db.create_document(owner, "irb-protocol", BOTH);

    assert.deepEqual(await db.document_db.get_document_by_id(created.id, owner), created);
    assert.equal(await db.document_db.get_document_by_id(created.id, other), null);
  });
});

describe("attach_document and get_documents_by_chat", () => {
  it("lists a chat's documents in the order attached", async () => {
    const user_id = await make_user(pool, "attacher");
    const chat_id = await make_chat(pool, user_id);
    const first = await db.document_db.create_document(user_id, "irb-protocol", BOTH);
    const second = await db.document_db.create_document(user_id, null, []);

    assert.equal(await db.document_db.attach_document(chat_id, first.id, user_id), true);
    assert.equal(await db.document_db.attach_document(chat_id, second.id, user_id), true);

    const listed = await db.document_db.get_documents_by_chat(chat_id, user_id);
    assert.deepEqual(listed.map((d) => d.id), [first.id, second.id]);
  });

  it("attaches once however often it is asked", async () => {
    const user_id = await make_user(pool, "repeat");
    const chat_id = await make_chat(pool, user_id);
    const record = await db.document_db.create_document(user_id, null, []);

    assert.equal(await db.document_db.attach_document(chat_id, record.id, user_id), true);
    assert.equal(await db.document_db.attach_document(chat_id, record.id, user_id), true);

    assert.equal((await db.document_db.get_documents_by_chat(chat_id, user_id)).length, 1);
  });

  it("refuses to attach across users, and lists nothing for another user", async () => {
    const owner = await make_user(pool, "doc-owner");
    const other = await make_user(pool, "chat-owner");
    const own_chat = await make_chat(pool, owner);
    const other_chat = await make_chat(pool, other);
    const record = await db.document_db.create_document(owner, null, []);

    assert.equal(await db.document_db.attach_document(other_chat, record.id, owner), false);
    assert.equal(await db.document_db.attach_document(own_chat, record.id, other), false);
    assert.equal(await db.document_db.attach_document(own_chat, record.id, owner), true);
    assert.deepEqual(await db.document_db.get_documents_by_chat(own_chat, other), []);
  });
});

describe("delete_document", () => {
  it("removes the user's document and its chat links, leaving the chat", async () => {
    const user_id = await make_user(pool, "deleter");
    const chat_id = await make_chat(pool, user_id);
    const record = await db.document_db.create_document(user_id, null, []);
    await db.document_db.attach_document(chat_id, record.id, user_id);

    assert.equal(await db.document_db.delete_document(record.id, user_id), true);

    assert.equal(await db.document_db.get_document_by_id(record.id, user_id), null);
    assert.deepEqual(await db.document_db.get_documents_by_chat(chat_id, user_id), []);
    assert.equal(await db.chat_db.get_chat_by_id(chat_id, user_id) !== null, true);
  });

  it("deletes nothing for another user", async () => {
    const owner = await make_user(pool, "keeper");
    const other = await make_user(pool, "intruder");
    const record = await db.document_db.create_document(owner, null, []);

    assert.equal(await db.document_db.delete_document(record.id, other), false);
    assert.notEqual(await db.document_db.get_document_by_id(record.id, owner), null);
  });
});

describe("add_version", () => {
  it("moves the head pointer and records the version, in order", async () => {
    const user_id = await make_user(pool, "writer");
    const record = await db.document_db.create_document(user_id, "irb-protocol", BOTH);
    const first_file = await make_file(pool, user_id);
    const second_file = await make_file(pool, user_id);

    const first = await db.document_db.add_version(
      record.id, user_id, 0, first_file, DocumentAuthor.ASSISTANT, "aims");
    const second = await db.document_db.add_version(
      record.id, user_id, 1, second_file, DocumentAuthor.USER, "background");

    assert.equal(first?.revision, 1);
    assert.equal(second?.revision, 2);
    const head = await db.document_db.get_head_version(record.id, user_id);
    assert.equal(head?.revision, 2);
    assert.equal(head?.file_id, second_file);
    assert.equal(head?.written_by, DocumentAuthor.USER);
    assert.equal(head?.section_id, "background");
    const versions = await db.document_db.get_versions(record.id, user_id);
    assert.deepEqual(versions.map((v) => [v.revision, v.file_id]), [[1, first_file], [2, second_file]]);
  });

  it("has no head version before the first write", async () => {
    const user_id = await make_user(pool, "unwritten");
    const record = await db.document_db.create_document(user_id, null, []);

    assert.equal(await db.document_db.get_head_version(record.id, user_id), null);
    assert.deepEqual(await db.document_db.get_versions(record.id, user_id), []);
  });

  it("refuses a write against a revision that has moved on, recording nothing", async () => {
    const user_id = await make_user(pool, "racer");
    const record = await db.document_db.create_document(user_id, "irb-protocol", BOTH);
    const by_user = await make_file(pool, user_id);
    const by_assistant = await make_file(pool, user_id);
    await db.document_db.add_version(record.id, user_id, 0, by_user, DocumentAuthor.USER, "aims");

    const stale = await db.document_db.add_version(
      record.id, user_id, 0, by_assistant, DocumentAuthor.ASSISTANT, "aims");

    assert.equal(stale, null);
    assert.equal((await db.document_db.get_document_by_id(record.id, user_id))?.revision, 1);
    assert.equal((await db.document_db.get_versions(record.id, user_id)).length, 1);
  });

  it("refuses another user's document, and a file that does not exist", async () => {
    const owner = await make_user(pool, "version-owner");
    const other = await make_user(pool, "version-other");
    const record = await db.document_db.create_document(owner, null, [DocumentAuthor.USER]);
    const file_id = await make_file(pool, owner);

    assert.equal(
      await db.document_db.add_version(record.id, other, 0, file_id, DocumentAuthor.USER, "body"),
      null);
    await assert.rejects(
      () => db.document_db.add_version(
        record.id, owner, 0, crypto.randomUUID(), DocumentAuthor.USER, "body"),
      /document_versions_file_id_fkey/);
    assert.equal((await db.document_db.get_document_by_id(record.id, owner))?.revision, 0);
  });

  it("shares one file between revisions, and keeps the file when the document goes", async () => {
    const user_id = await make_user(pool, "sharer");
    const record = await db.document_db.create_document(user_id, "irb-protocol", BOTH);
    const file_id = await make_file(pool, user_id);
    await db.document_db.add_version(record.id, user_id, 0, file_id, DocumentAuthor.USER, "aims");
    await db.document_db.add_version(record.id, user_id, 1, file_id, DocumentAuthor.USER, "aims");

    assert.equal(await db.document_db.delete_document(record.id, user_id), true);

    const file = await pool.query("SELECT 1 FROM files WHERE id = $1", [file_id]);
    assert.equal(file.rows.length, 1);
  });
});

// A document the user has written `count` times, each revision in its own
// file. The files are returned in revision order.
async function written_document(user_id: string, count: number) {
  const record = await db.document_db.create_document(user_id, "irb-protocol", BOTH);
  const files: string[] = [];
  for (let revision = 0; revision < count; revision += 1) {
    const file_id = await make_file(pool, user_id);
    await db.document_db.add_version(
      record.id, user_id, revision, file_id, DocumentAuthor.USER, "aims");
    files.push(file_id);
  }
  return { id: record.id, files };
}

describe("prune_versions", () => {
  it("keeps the newest versions, the head among them, and returns the files of the rest", async () => {
    const user_id = await make_user(pool, "pruner");
    const document = await written_document(user_id, 5);

    const released = await db.document_db.prune_versions(document.id, user_id, 2);

    assert.deepEqual(released.sort(), document.files.slice(0, 3).sort());
    const versions = await db.document_db.get_versions(document.id, user_id);
    assert.deepEqual(versions.map((v) => v.revision), [4, 5]);
    const head = await db.document_db.get_head_version(document.id, user_id);
    assert.equal(head?.file_id, document.files[4]);
    assert.equal((await db.document_db.get_document_by_id(document.id, user_id))?.revision, 5);
  });

  it("deletes nothing from a document within the limit, or one never written", async () => {
    const user_id = await make_user(pool, "within");
    const document = await written_document(user_id, 2);
    const unwritten = await written_document(user_id, 0);

    assert.deepEqual(await db.document_db.prune_versions(document.id, user_id, 2), []);
    assert.deepEqual(await db.document_db.prune_versions(unwritten.id, user_id, 1), []);
    assert.equal((await db.document_db.get_versions(document.id, user_id)).length, 2);
  });

  it("returns a file once, however many deleted versions named it", async () => {
    const user_id = await make_user(pool, "repeater");
    const record = await db.document_db.create_document(user_id, "irb-protocol", BOTH);
    const shared = await make_file(pool, user_id);
    for (let revision = 0; revision < 3; revision += 1) {
      await db.document_db.add_version(
        record.id, user_id, revision, shared, DocumentAuthor.USER, "aims");
    }

    assert.deepEqual(await db.document_db.prune_versions(record.id, user_id, 1), [shared]);
  });

  it("leaves another user's document and other documents alone", async () => {
    const owner = await make_user(pool, "prune-owner");
    const other = await make_user(pool, "prune-other");
    const document = await written_document(owner, 3);
    const untouched = await written_document(owner, 3);

    assert.deepEqual(await db.document_db.prune_versions(document.id, other, 1), []);
    await db.document_db.prune_versions(document.id, owner, 1);

    assert.equal((await db.document_db.get_versions(document.id, owner)).length, 1);
    assert.equal((await db.document_db.get_versions(untouched.id, owner)).length, 3);
  });

  it("refuses to keep fewer than one version", async () => {
    const user_id = await make_user(pool, "zero");
    const document = await written_document(user_id, 2);

    await assert.rejects(() => db.document_db.prune_versions(document.id, user_id, 0), /keep/);
    assert.equal((await db.document_db.get_versions(document.id, user_id)).length, 2);
  });
});

describe("get_document_head", () => {
  it("has no file before the first write, then names the head version's file", async () => {
    const user_id = await make_user(pool, "head-reader");
    const record = await db.document_db.create_document(user_id, "irb-protocol", BOTH);
    const first_file = await make_file(pool, user_id);
    const second_file = await make_file(pool, user_id);

    const unwritten = await db.document_db.get_document_head(record.id, user_id);
    assert.deepEqual(unwritten, { record, file_id: null });

    await db.document_db.add_version(record.id, user_id, 0, first_file, DocumentAuthor.USER, "aims");
    await db.document_db.add_version(record.id, user_id, 1, second_file, DocumentAuthor.USER, "aims");
    const head = await db.document_db.get_document_head(record.id, user_id);

    assert.equal(head?.record.revision, 2);
    assert.equal(head?.file_id, second_file);
  });

  it("returns nothing for another user", async () => {
    const owner = await make_user(pool, "head-owner");
    const other = await make_user(pool, "head-other");
    const record = await db.document_db.create_document(owner, null, []);

    assert.equal(await db.document_db.get_document_head(record.id, other), null);
  });
});
