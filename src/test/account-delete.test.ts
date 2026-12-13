import { describe, expect, it } from "vitest";

import { deletionRefusal } from "@/lib/account";

describe("deleting accounts", () => {
  it("lets the admin delete a merchant", () => {
    expect(
      deletionRefusal({ callerIsAdmin: true, callerId: "a", targetId: "m", targetIsAdmin: false }),
    ).toBeNull();
  });

  it("refuses a merchant deleting any account", () => {
    expect(
      deletionRefusal({ callerIsAdmin: false, callerId: "m", targetId: "x", targetIsAdmin: false }),
    ).not.toBeNull();
  });

  it("never deletes the admin account", () => {
    expect(
      deletionRefusal({ callerIsAdmin: true, callerId: "a", targetId: "a", targetIsAdmin: false }),
    ).not.toBeNull();
    expect(
      deletionRefusal({ callerIsAdmin: true, callerId: "a", targetId: "b", targetIsAdmin: true }),
    ).not.toBeNull();
  });
});
