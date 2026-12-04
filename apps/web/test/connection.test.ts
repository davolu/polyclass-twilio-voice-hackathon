import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MEDIA_UNREACHABLE, unreachableAfter } from "../lib/connection";

describe("media connection banner", () => {
  it("stays quiet on the browser error event and on a single drop", () => {
    assert.equal(unreachableAfter(0), null);
    assert.equal(unreachableAfter(1), null);
  });

  it("shows the banner only after a retry has also failed", () => {
    assert.equal(unreachableAfter(2), MEDIA_UNREACHABLE);
    assert.equal(unreachableAfter(5), MEDIA_UNREACHABLE);
  });
});
