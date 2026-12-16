import { describe, expect, it } from "vitest";
import {
  appStatusFor,
  demographics,
  effectiveSelection,
  ethnicityGroup,
  planDecisions,
} from "../final-selection";

describe("effectiveSelection", () => {
  it("keeps the stored certainty while it agrees with the board", () => {
    expect(effectiveSelection("deffo_accept", "accepted")).toBe("deffo_accept");
    expect(effectiveSelection("undecided", "standby")).toBe("undecided");
  });

  it("follows the board when the stored value is stale or missing", () => {
    expect(effectiveSelection("deffo_accept", "declined")).toBe("likely_reject");
    expect(effectiveSelection(null, "deferred")).toBe("on_hold");
    expect(effectiveSelection(null, "accepted")).toBe("likely_accept");
    expect(effectiveSelection("deffo_accept", "scored")).toBe("undecided");
  });
});

describe("appStatusFor", () => {
  it("leaves the board alone within the same group", () => {
    expect(appStatusFor("on_hold", "deferred")).toBe("deferred");
    expect(appStatusFor("deffo_accept", "accepted")).toBe("accepted");
  });

  it("moves the application when the group changes", () => {
    expect(appStatusFor("likely_accept", "standby")).toBe("accepted");
    expect(appStatusFor("on_hold", "accepted")).toBe("standby");
    expect(appStatusFor("deffo_reject", "accepted")).toBe("declined");
  });
});

describe("planDecisions", () => {
  it("records only changes and reports undecided applications", () => {
    const plan = planDecisions([
      { id: "1", ref_code: "A", selection: "deffo_accept", latestDecision: "accept" },
      { id: "2", ref_code: "B", selection: "likely_accept", latestDecision: "defer" },
      { id: "3", ref_code: "C", selection: "on_hold", latestDecision: "standby" },
      { id: "4", ref_code: "D", selection: "undecided", latestDecision: null },
    ]);
    expect(plan.unchanged).toBe(1);
    expect(plan.undecided).toEqual(["D"]);
    expect(plan.toRecord.map((r) => [r.ref_code, r.decision])).toEqual([
      ["B", "accept"],
      ["C", "defer"],
    ]);
  });
});

describe("ethnicityGroup", () => {
  it("groups option answers and leaves self-descriptions apart", () => {
    expect(ethnicityGroup("White")).toBe("White");
    expect(ethnicityGroup("Asian;East Asian")).toBe("Asian");
    expect(ethnicityGroup("Asian;Mixed or multiple racial or ethnic backgrounds")).toBe("Mixed");
    expect(ethnicityGroup("Prefer not to say")).toBe("Prefer not to say");
    expect(ethnicityGroup("A person")).toBe("Other / self-described");
    expect(ethnicityGroup(null)).toBe("Not stated");
  });
});

describe("demographics", () => {
  it("counts received against accepted", () => {
    const base = {
      q11_theme: "craft",
      q25_ethnicity: "White",
      q26_career_stage: "Mid",
      q27_under_35: false,
      q28_gender: "Female",
    };
    const tables = demographics([
      { ...base, status: "accepted", q24_region: "england_wales" },
      { ...base, status: "declined", q24_region: "other" },
    ]);
    expect(tables.find((t) => t.title === "Gender")?.rows).toEqual([
      { value: "Female", received: 2, accepted: 1 },
    ]);
    expect(tables.find((t) => t.title === "Location")?.rows).toEqual([
      { value: "England and Wales", received: 1, accepted: 1 },
      { value: "Outside England and Wales", received: 1, accepted: 0 },
    ]);
  });
});
