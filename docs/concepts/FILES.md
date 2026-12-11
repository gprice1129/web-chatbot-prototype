---
id: files
title: Files
summary: >
  Stored bytes plus a database row that describes them and says where they
  are. The lowest layer of stored content.
---

# Files

A file is stored bytes plus a database row that describes them and says where
they are. The row is a fat pointer: metadata and a location. The bytes live
outside the database.

Files are the lowest layer of stored content. [Documents](DOCUMENTS.md) are
built on top of them.

## The two halves

**The row** (table `files`) holds:

- who owns the file (`user_id`);
- what it is (`original_filename`, `mime_type`, `size_bytes`,
  `checksum_sha256`);
- where its bytes are (`storage_backend`, `storage_key`);
- how far parsing has got (`status`, `parse_error`).

**The bytes** live in a storage backend, under the row's `storage_key`.

## Storage backends

Code never reads the file system directly. It goes through the `FileService`
interface, which has three operations: write a stream, read a stream, delete.
A backend implements that interface and has a name. The row records the name,
so a file can always be routed back to the backend that holds its bytes.

This lets a Docker volume and an object store be treated the same way. Only
the local-disk backend exists today. The schema already names `s3`, `gcs` and
`azure` for later.

## Properties

- **A file belongs to one user.** Every read checks the owner.
- **A file's bytes are not edited.** New content is a new file.
- **Files are deduplicated per user.** Two files of the same user cannot have
  the same checksum. Storing bytes the user already has returns the existing
  row, and the new copy of the bytes is removed.
- **A file does not know what uses it.** Other things name files; see below.

## What names a file

A file is useful only while something names it:

| named by | meaning |
| --- | --- |
| a chat (`chat_files`) | the file was uploaded to the chat |
| a chat message (`chat_message_files`) | the file was sent with that message |
| a project (`project_files`) | the file belongs to the project |
| a document version (`document_versions`) | the file is the document's content at one revision |

Because of deduplication, one file can be named by several of these at once.
So nothing that names a file owns it. A file may be deleted only when nothing
names it any longer.

## Uploads and parsing

An uploaded file moves through a lifecycle: `uploaded`, then `queued`, then
`parsed` or `parse_failed`. Parsing extracts the text of a PDF or Word file so
a bot can read it. Today that text is stored beside the original bytes, as a
second blob that has no row of its own.

## Where to look

| what | where |
| --- | --- |
| the table | `config/db/migrations/004_create_files.sql` |
| the rows | `packages/db/src/files.ts` |
| the storage interface and the local backend | `packages/file_storage/src` |
| upload, status and download | `packages/aim_hi_webserver/src/route/file-upload.ts`, `file-status.ts`, `file-download.ts` |
