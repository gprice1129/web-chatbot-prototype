export {
  FileService,
  LocalFileService,
  WriteResult,
}

import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { is_descendant_path } from "common";
import { FileService, WriteResult } from "./file-service.js";

interface LocalFileServiceConfig {
  base_path: string;
}

// What ends the name of a file that is still being written.
const PARTIAL_SUFFIX = ".partial";

class LocalFileService implements FileService {
  readonly backend = "local";
  private _base_path: string;

  constructor(cfg: LocalFileServiceConfig) {
    this._base_path = path.resolve(cfg.base_path);
  }

  // TODO:[file storage] sweep leftover partial files, at startup or on a
  // schedule. One is left when the process dies mid-write, or when a failed
  // write cannot remove its own.
  async write(stream: Readable, storage_key?: string): Promise<WriteResult> {
    storage_key ??= uuid_to_path(crypto.randomUUID());
    const file_path = this._file_path_of(storage_key);
    const partial_path = partial_path_for(file_path);
    const hash = crypto.createHash("sha256");
    let size_bytes = 0;
    try {
      await fs.promises.mkdir(path.dirname(file_path), { recursive: true });
      await pipeline(
        stream,
        async function* (source: AsyncIterable<Buffer>) {
          for await (const chunk of source) {
            hash.update(chunk);
            size_bytes += chunk.length;
            yield chunk;
          }
        },
        fs.createWriteStream(partial_path),
      );
      await fs.promises.rename(partial_path, file_path);
    } catch (err) {
      // Best-effort cleanup; surface the original failure to the caller so
      // they can decide how to map it (HTTP code, retry, etc.).
      await fs.promises.unlink(partial_path).catch(() => {});
      throw err;
    }
    return {
      storage_key,
      size_bytes,
      checksum_sha256: hash.digest("hex"),
    };
  }

  async read(storage_key: string): Promise<Readable> {
    const stream = fs.createReadStream(this._file_path_of(storage_key));
    await new Promise<void>((resolve, reject) => {
      stream.once("open", () => resolve());
      stream.once("error", reject);
    });
    return stream;
  }

  async delete(storage_key: string): Promise<void> {
    try {
      await fs.promises.unlink(this._file_path_of(storage_key));
    } catch (err) {
      if (err instanceof Error && "code" in err && err.code === "ENOENT") return;
      throw err;
    }
  }

  // Where a key's file is on disk. Throws on a key that names anything but a
  // place inside the base folder, so no key can reach a file outside it.
  private _file_path_of(storage_key: string): string {
    const file_path = path.resolve(this._base_path, storage_key);
    if (!is_descendant_path(file_path, this._base_path)) {
      throw new Error(`Storage key is outside the storage folder: "${storage_key}"`);
    }
    return file_path;
  }
}

// Where a file is written until it is whole. It sits beside the file, so
// moving it into place is one step, and its name is its own, so two writes to
// one key never share it. The suffix marks it as safe to remove.
function partial_path_for(file_path: string): string {
  return `${file_path}.${crypto.randomUUID()}${PARTIAL_SUFFIX}`;
}

// Shard a UUID across `depth` directories of `chars` hex chars each, so a
// large number of files doesn't pile up in a single directory. The full
// UUID is appended as the leaf so the on-disk name is self-describing.
function uuid_to_path(uuid: string, depth: number = 2, chars: number = 2): string {
  const clean = uuid.replaceAll("-", "");
  const parts: string[] = [];
  for (let i = 0; i < depth; i++) {
    parts.push(clean.slice(i * chars, i * chars + chars));
  }
  parts.push(uuid);
  return path.join(...parts);
}
