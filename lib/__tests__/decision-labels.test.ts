import { describe, it, expect } from "vitest";
import { OFFERED_DECISIONS, decisionLabel } from "@/lib/decision-labels";

describe("decision labels", () => {
  it("offers Accept, Decline and On hold only", () => {
    expect(OFFERED_DECISIONS.map(decisionLabel)).toEqual(["Accept", "Decline", "On hold"]);
  });
  it("still labels older standby/reserve decisions", () => {
    expect(decisionLabel("standby")).toBe("Standby");
    expect(decisionLabel("reserve")).toBe("Reserve");
  });
});
