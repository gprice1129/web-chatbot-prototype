---
id: documents
title: Documents
summary: >
  Versioned text held in named sections, optionally following a template,
  which a user, an assistant, both or neither may write. Each version is
  stored as a file.
edges:
  depends_on: [files]
---

# Documents

A document is versioned text held in named sections. It may follow a template.
A user, an assistant, both or neither may be allowed to write it.

Documents are built on top of [files](FILES.md). A document is not a file. It
is a pointer over many files, one for each version of its content.

## What a document holds

**Kept once, on the document's row** (table `documents`):

- who owns it (`user_id`);
- the template it follows, if any (`template_id`);
- who may write it (`writable_by`);
- its revision: a count of the writes made, which also names the current
  version.

**Kept per version, in a file:** the sections, as JSON. Each section that has
been written holds its text, its status, who wrote it and when. A section
nobody has written is absent.

## Sections and templates

A template fixes the sections one kind of document has, in order. For each
section it gives an id, a title, whether the section is required, and guidance
on what belongs in it. The guidance is written twice: once for the assistant
and once for the user.

A document that follows no template has one section, its body.

A section's status says where it stands, as its author judged it:
`incomplete`, `draft`, `needs_review` or `complete`. The assistant's writing
tool does not offer `complete`. That judgement is the user's.

## Writers

`writable_by` is any subset of `user` and `assistant`.

| `writable_by` | meaning |
| --- | --- |
| both | the user and the assistant write it together |
| one | only that author writes it; the other reads it |
| neither | read-only: text that already exists and nobody writes again |

## Writes and versions

A document changes one section at a time. A write names a section, its new
text and status, its author, and the revision the author read.

A write is accepted only when all three hold:

1. the author is in `writable_by`;
2. the section is one the document has;
3. the revision named is the document's current one.

The third rule means no author overwrites what it has not seen. A write made
against an older revision is refused as stale. The author reads the document
again and decides what to do.

An accepted write never changes stored content in place. It produces the next
version:

1. the new sections are stored as a new file;
2. the revision moves forward by one and a row in `document_versions` links
   that revision to the file.

Blank text erases a section. An erasure is a write, so it also produces a
version.

The current content is always the version the revision names. A document at
revision 0 has no versions and no content yet.

## How documents use files

- **Every version is a file.** It is a file that belongs to no chat.
- **A version does not own its file.** Files are deduplicated per user, so two
  versions with identical content share one file. That file could also be an
  upload in a chat.
- **Old versions are dropped.** Only a document's newest versions are kept, up
  to `DOCUMENT_MAX_VERSIONS`. After each write the older version rows are
  deleted, and then the files that nothing names any longer.

## Documents and chats

A document is attached to a chat through `chat_documents`. The link is
many-to-many. Deleting a chat removes the link only. The document and its
versions stay.

A chat in a document-writing application opens its document the first time it
is asked for. The assistant sees the document in its context each turn and
writes sections through a tool. The user writes sections through the API.
Both kinds of write go through the same rules.

## Where to look

| what | where |
| --- | --- |
| the vocabulary and the rules of a write | `packages/common/src/document.ts` |
| the tables | `config/db/migrations/013_create_documents.sql` |
| the rows | `packages/db/src/documents.ts` |
| reading, writing and pruning versions | `packages/aim_hi_webserver/src/lib/document-store.ts` |
| the HTTP routes | `packages/aim_hi_webserver/src/plugin/documents.ts` |
| the assistant's writing tool | `packages/aim_hi_chatbot/src/tools/document.ts` |
| the templates | `packages/static/templates` |
