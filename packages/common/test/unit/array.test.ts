import { describe, it } from "node:test";
import * as assert from "node:assert/strict";

import { distinct_values } from "common";

describe("distinct_values", () => {
  it("keeps each value once, where it was first seen", () => {
    assert.deepEqual(distinct_values(["b", "a", "b", "c", "a"]), ["b", "a", "c"]);
  });

  it("leaves an array with no repeats as it is", () => {
    assert.deepEqual(distinct_values([3, 1, 2]), [3, 1, 2]);
  });

  it("gives an empty array for an empty array", () => {
    assert.deepEqual(distinct_values([]), []);
  });

  it("does not change the array it is given", () => {
    const values = ["a", "a"];
    distinct_values(values);
    assert.deepEqual(values, ["a", "a"]);
  });

  it("keeps two objects with the same contents as two values", () => {
    assert.deepEqual(distinct_values([{ id: 1 }, { id: 1 }]), [{ id: 1 }, { id: 1 }]);
  });
});
