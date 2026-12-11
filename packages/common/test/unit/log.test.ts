import { describe, it } from "node:test";
import * as assert from "node:assert/strict";

import {
  resolve_fields,
  default_logger,
} from "#common/log.js";

describe("resolve_fields", () => {
  it("gives no fields when none were passed", () => {
    assert.deepEqual(resolve_fields(), {});
  });

  it("hands back fields passed as a value", () => {
    assert.deepEqual(resolve_fields({ file_id: "f1" }), { file_id: "f1" });
  });

  it("builds fields passed as a function", () => {
    assert.deepEqual(resolve_fields(() => ({ file_id: "f1" })), { file_id: "f1" });
  });

  it("gives what a function threw as the only field", () => {
    const thrown = new Error("no such file");
    const fields = resolve_fields(() => {
      throw thrown;
    });
    assert.deepEqual(Object.keys(fields), ["log_fields_error"]);
    assert.equal(fields["log_fields_error"], thrown);
  });
});

describe("default_logger", () => {
  it("never builds lazy fields", () => {
    let built = 0;
    const fields = () => {
      built += 1;
      return {};
    };
    const logger = default_logger();
    logger.debug("parsed", fields);
    logger.info("parsed", fields);
    logger.warn("parsed", fields);
    logger.error("parsed", fields);
    logger.child({ job_id: "j1" }).error("parsed", fields);
    assert.equal(built, 0);
  });
});
