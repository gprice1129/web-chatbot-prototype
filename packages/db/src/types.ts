export {
  Application,
  Chat,
  ChatMemory,
  ChatMessage,
  ChatMessageRole,
  ChatMessageWithFileIds,
  ChatTitleAuthor,
  ChatTranscriptTurn,
  DocumentHead,
  DocumentRecord,
  DocumentVersion,
  File,
  FileStatus,
  Project,
  Session,
  User
}

import type { DocumentAuthor } from "common";

enum FileStatus {
  UPLOADED = "uploaded",
  QUEUED = "queued",
  PARSED = "parsed",
  PARSE_FAILED = "parse_failed",
}

enum ChatMessageRole {
  USER = "user",
  ASSISTANT = "assistant",
  SYSTEM = "system",
  TOOL = "tool",
}

// Who may give a chat its title.
enum ChatTitleAuthor {
  USER = "user",
  ASSISTANT = "assistant",
}

interface Session {
  id: string;
  user_id: string;
  session_token: string;
  auth_method: string;
  created_at: Date;
  expires_at: Date;
  last_activity_at: Date;
  revoked_at: Date | null;
  ip_address: string | null;
  user_agent: string | null;
}

interface User {
  id: string;
  password_hash: string;
}

interface Application {
  id: string;
  slug: string;
  name: string;
  description: string | null;
}

interface Chat {
  id: string;
  user_id: string;
  title: string;
  // Null while the chat has the title it was created with.
  titled_by: ChatTitleAuthor | null;
  application_slug: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

interface Project {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  instructions: string | null;
  memory_enabled: boolean;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

interface ChatMessage {
  id: string;
  chat_id: string;
  role: ChatMessageRole;
  content: string;
  metadata: Record<string, unknown>;
  created_at: Date;
}

interface ChatMessageWithFileIds extends ChatMessage {
  file_ids: string[];
}

interface ChatTranscriptTurn {
  role: ChatMessageRole;
  content: string;
  created_at: Date;
}

interface ChatMemory {
  id: string;
  chat_id: string;
  user_id: string;
  kind: string;
  content: string;
  source_through: Date;
  created_at: Date;
  updated_at: Date;
}

interface File {
  id: string;
  user_id: string;
  original_filename: string | null;
  mime_type: string;
  size_bytes: string; // bigint deserializes to string from pg
  checksum_sha256: string | null;
  storage_backend: string;
  storage_key: string;
  status: FileStatus;
  parse_error: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
  updated_at: Date;
}

// A document's row: identity, owner and head pointer. Its content is the
// version whose revision equals `revision`; none before the first write.
interface DocumentRecord {
  id: string;
  user_id: string;
  template_id: string | null;
  writable_by: DocumentAuthor[];
  revision: number;
  created_at: Date;
  updated_at: Date;
}

// One revision of a document: the file holding it, and the write that made it.
interface DocumentVersion {
  document_id: string;
  revision: number;
  file_id: string;
  written_by: DocumentAuthor;
  section_id: string;
  created_at: Date;
}

// A document's row with the id of the file holding its current content, null
// before the first write.
interface DocumentHead {
  record: DocumentRecord;
  file_id: string | null;
}
