import { describe, expect, it } from "vitest";
import { DEFAULT_COLUMNS, compareValues, moveColumn, restoreColumns, type SortValue } from "../selection-table";

describe("compareValues", () => {
  const sorted = (values: SortValue[], desc: boolean) => [...values].sort((a, b) => compareValues(a, b, desc));

  it("keeps empty values at the bottom in both directions", () => {
    expect(sorted([null, 4.2, 6, ""], false).slice(0, 2)).toEqual([4.2, 6]);
    expect(sorted([null, 4.2, 6, ""], true).slice(0, 2)).toEqual([6, 4.2]);
  });

  it("sorts text without regard to case and with numbers in numeric order", () => {
    expect(sorted(["W1-010", "w1-002", "W1-009"], false)).toEqual(["w1-002", "W1-009", "W1-010"]);
  });
});

describe("moveColumn", () => {
  it("lands after the target when dragged rightwards and before it when dragged leftwards", () => {
    expect(moveColumn(["score", "note", "topic"], "score", "topic")).toEqual(["note", "topic", "score"]);
    expect(moveColumn(["score", "note", "topic"], "topic", "score")).toEqual(["topic", "score", "note"]);
  });
});

describe("restoreColumns", () => {
  it("falls back to the default order", () => {
    expect(restoreColumns(null)).toEqual(DEFAULT_COLUMNS);
    expect(restoreColumns("nonsense")).toEqual(DEFAULT_COLUMNS);
  });

  it("keeps the saved order, drops unknown names and appends missing ones", () => {
    const restored = restoreColumns(["topic", "gone", "score", "topic"]);
    expect(restored.slice(0, 2)).toEqual(["topic", "score"]);
    expect([...restored].sort()).toEqual([...DEFAULT_COLUMNS].sort());
  });
});
