// End-to-end check of a chat's document: opened through an application, then
// read and written by its id.
//
// As `testuser`, logging in once:
//   1. The IRB protocol application opens a chat's document, and opening it
//      again answers the same document.
//   2. The document's template is read by id, a section is written, and the
//      document reads back as written.
//   3. A turn with no message has Ally speak first in the new chat. Only its
//      reply is recorded, and a second such turn is refused.
//   4. One turn with Ally is answered and recorded on the chat. The document
//      then holds whatever Ally wrote during it, and the chat has whatever
//      name Ally gave it.
//   5. Once the user has named the chat, a turn that asks Ally to rename it
//      leaves the user's name in place.
//   6. A turn that names a focus has Ally work on that one section: no other
//      section moves. A focus on an unknown section, or with no message, is
//      refused.
//   7. A write is refused when its revision is stale, its section or document
//      is unknown, or its body or document id is malformed.
//   8. A chat of another application, or an unknown chat, is refused on open.
//   9. An application with no document refuses a turn with no message, and a
//      turn that names a focus.
//
//   npm run document-round-trip -- [base-url]
//
// Checks 3, 4, 5 and 6 make one model call each when the server has
// MODEL_MODE=real; under MODEL_MODE=mock the replies are canned and Ally
// writes and names nothing. The server must be running with AUTH_MODE=mock,
// which seeds `testuser` and configures the mock auth service to ignore the
// password.

import assert from "node:assert";
import { randomUUID } from "node:crypto";

// Match `curl -k` for the local self-signed cert. Set before any fetch so undici
// picks it up when the global dispatcher is created.
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

const IRB_PROTOCOL = "irb-protocol";

// What the turn tells Ally: enough to draft a section, and a request to.
const TURN_MESSAGE =
  "The study is titled 'Readmissions after hip replacement, 2018 to 2023'. "
  + "The principal investigator is Dr. Jane Doe in the Department of Medicine. "
  + "Please draft the title and personnel section now.";

// What the user calls the chat, and how they then ask Ally to rename it.
const USER_TITLE = "Named by the user";
const RENAME_MESSAGE =
  "The study is now about knee replacements. Please rename this chat to match.";

// The section the user chooses to work on, and what they tell Ally about it.
const FOCUS_SECTION = "aims";
const FOCUS_MESSAGE =
  "The study has one aim: to estimate the 30-day readmission rate after knee "
  + "replacement from 2018 to 2023. Please write this section now.";

interface Session {
  base_url: string;
  cookie: string;
}

interface Response {
  status: number;
  body: string;
}

interface Section {
  text: string;
  status: string;
  written_by: string;
  written_at: string;
}

interface Document {
  template_id: string | null;
  writable_by: string[];
  revision: number;
  sections: Record<string, Section>;
}

interface OpenedDocument {
  id: string;
  document: Document;
}

interface TurnReply {
  message: string[];
  tool_rounds: { text: string[]; calls: { name: string; input: unknown; ok: boolean }[] }[];
}

interface ListedChat {
  id: string;
  title: string;
  application: string | null;
}

interface Template {
  id: string;
  title: string;
  sections: { id: string; title: string; required: boolean; guidance: string }[];
}

// Log in and keep the session cookie for every later request.
async function login(base_url: string, username: string, password: string): Promise<Session> {
  const res = await fetch(`${base_url}/api/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (res.status !== 200) {
    throw new Error(`Login failed (HTTP ${res.status}): ${await res.text()}`);
  }
  const cookie = res.headers.getSetCookie()
    .map((sc) => sc.split(";", 1)[0]!)
    .find((c) => c.startsWith("session="));
  if (!cookie) throw new Error("Login response had no session cookie");
  return { base_url, cookie };
}

// One API request that returns its status instead of throwing.
async function request(
    session: Session, method: string, api_path: string, body?: object): Promise<Response> {
  const headers: Record<string, string> = { Cookie: session.cookie };
  if (undefined !== body) headers["Content-Type"] = "application/json";
  const res = await fetch(`${session.base_url}/api${api_path}`, {
    method,
    headers,
    body: undefined === body ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: await res.text() };
}

// Asserts a response's status, showing its body on failure.
function expect_status(res: Response, status: number, what: string): void {
  assert.strictEqual(res.status, status, `${what}: expected ${status}, got ${res.status}: ${res.body}`);
}

// A new, unregistered chat's id.
async function create_chat(session: Session, title: string): Promise<string> {
  const res = await request(session, "POST", "/chats", { title });
  expect_status(res, 200, "chat create");
  return (JSON.parse(res.body) as { id: string }).id;
}

// A chat as GET /chats lists it.
async function listed_chat(session: Session, chat_id: string): Promise<ListedChat> {
  const res = await request(session, "GET", "/chats");
  expect_status(res, 200, "chat list");
  const { chats } = JSON.parse(res.body) as { chats: ListedChat[] };
  const chat = chats.find((c) => c.id === chat_id);
  assert.ok(chat, `chat ${chat_id} missing from GET /chats`);
  return chat;
}

// The chat's document as the IRB protocol application opens it.
async function open_document(session: Session, chat_id: string): Promise<OpenedDocument> {
  const res = await request(
    session, "PUT", `/applications/${IRB_PROTOCOL}/chats/${chat_id}/document`);
  expect_status(res, 200, "document open");
  return JSON.parse(res.body) as OpenedDocument;
}

// The document as it stands, read by its id.
async function read_document(session: Session, document_id: string): Promise<Document> {
  const res = await request(session, "GET", `/documents/${document_id}`);
  expect_status(res, 200, "document read");
  return (JSON.parse(res.body) as { document: Document }).document;
}

// One section write, answered with whatever the server says.
async function write_section(
    session: Session,
    document_id: string,
    section_id: string,
    body: object): Promise<Response> {
  return request(session, "PUT", `/documents/${document_id}/sections/${section_id}`, body);
}

// Opening makes the chat's document once, and registers the chat.
async function check_open(session: Session, chat_id: string): Promise<OpenedDocument> {
  const opened = await open_document(session, chat_id);

  assert.deepStrictEqual(opened.document, {
    template_id: IRB_PROTOCOL,
    writable_by: ["user", "assistant"],
    revision: 0,
    sections: {},
  });
  assert.strictEqual((await listed_chat(session, chat_id)).application, IRB_PROTOCOL);
  assert.deepStrictEqual(await open_document(session, chat_id), opened, "repeated open");
  return opened;
}

// The document's template is served by id, each section with its guidance for
// the user and without what is written for the model.
async function check_template(session: Session, template_id: string): Promise<Template> {
  const res = await request(session, "GET", `/templates/${template_id}`);
  expect_status(res, 200, "template read");
  const { template } = JSON.parse(res.body) as { template: Template };

  assert.strictEqual(template.id, template_id);
  assert.ok(template.sections.length > 0, "template has no sections");
  for (const section of template.sections) {
    assert.deepStrictEqual(Object.keys(section).sort(), ["guidance", "id", "required", "title"]);
    assert.ok(section.guidance.trim().length > 0, `section ${section.id} has no guidance`);
  }
  expect_status(await request(session, "GET", "/templates/no-such-template"), 404,
    "unknown template");
  return template;
}

// A written section is answered, read back by id, and seen on the next open.
async function check_write(
    session: Session,
    chat_id: string,
    document_id: string,
    section_id: string): Promise<void> {
  const res = await write_section(session, document_id, section_id,
    { revision: 0, text: "Written by the round trip.", status: "draft" });
  expect_status(res, 200, "section write");
  const { document } = JSON.parse(res.body) as { document: Document };

  assert.strictEqual(document.revision, 1);
  assert.deepStrictEqual(Object.keys(document.sections), [section_id]);
  const section = document.sections[section_id]!;
  assert.strictEqual(section.text, "Written by the round trip.");
  assert.strictEqual(section.status, "draft");
  assert.strictEqual(section.written_by, "user");
  assert.deepStrictEqual(await read_document(session, document_id), document, "read after write");
  assert.deepStrictEqual(
    await open_document(session, chat_id), { id: document_id, document }, "open after write");
}

// The sections a turn's reply says Ally wrote.
function sections_ally_wrote(reply: TurnReply): string[] {
  return reply.tool_rounds
    .flatMap((round) => round.calls)
    .filter((call) => "update_section" === call.name && call.ok)
    .map((call) => (call.input as { section_id: string }).section_id);
}

// The roles and contents of a chat's messages, oldest first.
async function messages_of(
    session: Session, chat_id: string): Promise<{ role: string; content: string }[]> {
  const res = await request(session, "GET", `/chats/${chat_id}/messages`);
  expect_status(res, 200, "chat messages");
  return (JSON.parse(res.body) as { messages: { role: string; content: string }[] }).messages;
}

// After a reply the document holds what the reply says Ally wrote: those
// sections are Ally's, or nothing moved.
async function expect_document_follows(
    session: Session, document_id: string, before: Document, reply: TurnReply): Promise<void> {
  const after = await read_document(session, document_id);
  const written = sections_ally_wrote(reply);
  if (0 === written.length) {
    assert.deepStrictEqual(after, before, "the document moved though Ally wrote nothing");
    return;
  }
  assert.ok(after.revision > before.revision, "Ally wrote, but the document did not move");
  for (const section_id of written) {
    assert.strictEqual(after.sections[section_id]?.written_by, "assistant", `section ${section_id}`);
  }
}

// The name a reply says Ally gave the chat, as the server tidies it. Null when
// Ally gave none.
function name_ally_gave(reply: TurnReply): string | null {
  const given = reply.tool_rounds
    .flatMap((round) => round.calls)
    .filter((call) => "set_title" === call.name && call.ok)
    .at(-1);
  if (undefined === given) return null;
  return (given.input as { title: string }).title.replace(/\s+/g, " ").trim();
}

// After a reply the chat has the name the reply says Ally gave it, or the
// name it had.
async function expect_title_follows(
    session: Session, chat_id: string, before: string, reply: TurnReply): Promise<void> {
  const { title } = await listed_chat(session, chat_id);
  assert.strictEqual(title, name_ally_gave(reply) ?? before);
}

// A turn with no message has Ally speak first in a chat nobody has spoken in.
// Only its reply is recorded, and the chat cannot be opened twice.
async function check_opening(session: Session, chat_id: string, document_id: string): Promise<void> {
  const before = await read_document(session, document_id);
  const res = await request(session, "POST", `/applications/${IRB_PROTOCOL}`, { chat_id });
  expect_status(res, 200, "opening");
  const reply = JSON.parse(res.body) as TurnReply;

  assert.ok(reply.message.length > 0, "the opening said nothing");
  const messages = await messages_of(session, chat_id);
  assert.deepStrictEqual(messages.map((message) => message.role), ["assistant"]);
  await expect_document_follows(session, document_id, before, reply);
  expect_status(
    await request(session, "POST", `/applications/${IRB_PROTOCOL}`, { chat_id }),
    409, "opening of a chat that has begun");
}

// One turn with Ally, after its opening, is answered and recorded. The
// document then holds what Ally wrote, and the chat has the name Ally gave it.
async function check_turn(session: Session, chat_id: string, document_id: string): Promise<void> {
  const before = await read_document(session, document_id);
  const { title } = await listed_chat(session, chat_id);
  const res = await request(
    session, "POST", `/applications/${IRB_PROTOCOL}`, { chat_id, message: TURN_MESSAGE });
  expect_status(res, 200, "turn");
  const reply = JSON.parse(res.body) as TurnReply;

  assert.ok(reply.message.length > 0, "the turn answered nothing");
  const messages = await messages_of(session, chat_id);
  assert.deepStrictEqual(
    messages.map((message) => message.role), ["assistant", "user", "assistant"]);
  assert.strictEqual(messages[1]!.content, TURN_MESSAGE);
  await expect_document_follows(session, document_id, before, reply);
  await expect_title_follows(session, chat_id, title, reply);
}

// Once the user has named the chat, Ally cannot rename it, even when asked.
async function check_user_title_stands(session: Session, chat_id: string): Promise<void> {
  expect_status(
    await request(session, "PATCH", `/chats/${chat_id}`, { title: USER_TITLE }), 200, "rename");
  const res = await request(
    session, "POST", `/applications/${IRB_PROTOCOL}`, { chat_id, message: RENAME_MESSAGE });
  expect_status(res, 200, "turn after the user's rename");
  const reply = JSON.parse(res.body) as TurnReply;

  assert.strictEqual(name_ally_gave(reply), null, "the reply says Ally renamed the user's chat");
  assert.strictEqual((await listed_chat(session, chat_id)).title, USER_TITLE);
}

// A turn that names a focus has Ally work on that section alone: whatever it
// writes is that section, and every other section stays as it was.
async function check_focus(session: Session, chat_id: string, document_id: string): Promise<void> {
  const before = await read_document(session, document_id);
  const res = await request(session, "POST", `/applications/${IRB_PROTOCOL}`,
    { chat_id, message: FOCUS_MESSAGE, focus: FOCUS_SECTION });
  expect_status(res, 200, "focused turn");
  const reply = JSON.parse(res.body) as TurnReply;

  assert.ok(reply.message.length > 0, "the focused turn answered nothing");
  for (const section_id of sections_ally_wrote(reply)) {
    assert.strictEqual(section_id, FOCUS_SECTION, "Ally wrote a section out of focus");
  }
  await expect_document_follows(session, document_id, before, reply);
  const after = await read_document(session, document_id);
  for (const [section_id, section] of Object.entries(before.sections)) {
    if (FOCUS_SECTION === section_id) continue;
    assert.deepStrictEqual(after.sections[section_id], section, `section ${section_id} moved`);
  }
}

// A focus the server must refuse, none of which moves the document.
async function check_refused_focus(
    session: Session, chat_id: string, document_id: string): Promise<void> {
  const before = await read_document(session, document_id);
  const turn = (body: object) =>
    request(session, "POST", `/applications/${IRB_PROTOCOL}`, { chat_id, ...body });

  expect_status(
    await turn({ message: FOCUS_MESSAGE, focus: "no_such_section" }),
    400, "focus on an unknown section");
  expect_status(await turn({ focus: FOCUS_SECTION }), 400, "focus with no message");
  assert.deepStrictEqual(await read_document(session, document_id), before, "document moved");
}

// Writes the server must refuse, none of which moves the document.
async function check_refused_writes(
    session: Session, document_id: string, section_id: string): Promise<void> {
  const before = await read_document(session, document_id);
  const write = { revision: before.revision, text: "Refused.", status: "draft" };

  expect_status(
    await write_section(session, document_id, section_id, { ...write, revision: 0 }),
    409, "write against a stale revision");
  expect_status(
    await write_section(session, document_id, "no_such_section", write),
    404, "write of an unknown section");
  expect_status(
    await write_section(session, document_id, section_id, { ...write, status: "empty" }),
    400, "write with an unknown status");
  expect_status(
    await write_section(session, randomUUID(), section_id, write),
    404, "write to an unknown document");
  expect_status(
    await write_section(session, "not-a-uuid", section_id, write),
    400, "write to a malformed document id");
  assert.deepStrictEqual(await read_document(session, document_id), before, "document moved");
}

// Reads the server must refuse.
async function check_refused_reads(session: Session): Promise<void> {
  expect_status(await request(session, "GET", `/documents/${randomUUID()}`), 404,
    "read of an unknown document");
  expect_status(await request(session, "GET", "/documents/not-a-uuid"), 400,
    "read of a malformed document id");
}

// Another application's chat, and an unknown chat, are refused on open.
async function check_refused_opens(session: Session, chat_ids: string[]): Promise<void> {
  const chat_id = await create_chat(session, "Document: another application's chat");
  chat_ids.push(chat_id);
  expect_status(
    await request(session, "PUT", `/applications/ally/chats/${chat_id}`), 200,
    "registration to ally");

  expect_status(
    await request(session, "PUT", `/applications/${IRB_PROTOCOL}/chats/${chat_id}/document`),
    409, "open for another application's chat");
  expect_status(
    await request(
      session, "PUT", `/applications/${IRB_PROTOCOL}/chats/${randomUUID()}/document`),
    404, "open for an unknown chat");
}

// An application with no document does not open and has no section to focus
// on, so it refuses a turn with no message and a turn that names a focus.
async function check_application_without_document(
    session: Session, chat_ids: string[]): Promise<void> {
  const chat_id = await create_chat(session, "Document: an application with no document");
  chat_ids.push(chat_id);
  expect_status(
    await request(session, "POST", "/applications/ally", { chat_id }),
    400, "turn with no message where the application does not open");
  expect_status(
    await request(session, "POST", "/applications/ally",
      { chat_id, message: FOCUS_MESSAGE, focus: FOCUS_SECTION }),
    400, "focus where the application has no document");
}

export async function document_round_trip(base_url: string): Promise<void> {
  const username = process.env.TEST_USERNAME ?? "testuser";
  const password = process.env.TEST_PASSWORD ?? "irrelevant";
  const session = await login(base_url, username, password);
  const chat_ids: string[] = [];
  try {
    const chat_id = await create_chat(session, "Document: round trip");
    chat_ids.push(chat_id);
    const opened = await check_open(session, chat_id);
    const template = await check_template(session, IRB_PROTOCOL);
    const section_id = template.sections[0]!.id;
    await check_write(session, chat_id, opened.id, section_id);
    await check_opening(session, chat_id, opened.id);
    await check_turn(session, chat_id, opened.id);
    await check_user_title_stands(session, chat_id);
    await check_focus(session, chat_id, opened.id);
    await check_refused_focus(session, chat_id, opened.id);
    await check_refused_writes(session, opened.id, section_id);
    await check_refused_reads(session);
    await check_refused_opens(session, chat_ids);
    await check_application_without_document(session, chat_ids);
  } finally {
    for (const chat_id of chat_ids) {
      await request(session, "DELETE", `/chats/${chat_id}`);
    }
  }
}

// CLI driver — when run via `npm run document-round-trip`, exercise the checks
// against a live server. Throws on any failed assertion or request, which
// surfaces as a non-zero exit code.
if (import.meta.url === `file://${process.argv[1]}`) {
  await document_round_trip(process.argv[2] ?? "http://localhost:8080");
  console.log("document round trip: OK");
}
