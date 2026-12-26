import { expect, it } from "vitest";
import { CANVAS_NODE_LIMIT, createCanvasCapacityBudget } from "./canvasCapacity";

it("allows the 500th node, rejects whole over-capacity batches and allows edits/deletion", () => {
  const budget = createCanvasCapacityBudget();
  expect(CANVAS_NODE_LIMIT).toBe(500);
  expect(budget.accepts(499, 500)).toBe(true);
  expect(budget.accepts(499, 501)).toBe(false);
  expect(budget.accepts(500, 501)).toBe(false);
  expect(budget.accepts(500, 500)).toBe(true);
  expect(budget.accepts(500, 499)).toBe(true);
  expect(budget.accepts(499, 500)).toBe(true);
});

it("reserves a whole asynchronous upload against later additions without consuming task results", () => {
  const budget = createCanvasCapacityBudget();
  expect(budget.reserve("upload", 498, 3)).toBe(false);
  expect(budget.reserve("upload", 498, 2)).toBe(true);
  expect(budget.canAdd(498, 1)).toBe(false);
  expect(budget.consume("upload")).toBe(true);
  expect(budget.accepts(498, 499)).toBe(true);
  expect(budget.canAdd(499, 1)).toBe(false);
  expect(budget.accepts(499, 499)).toBe(true);
  expect(budget.consume("upload")).toBe(true);
  expect(budget.accepts(499, 500)).toBe(true);
  expect(budget.consume("upload")).toBe(false);
});

it("releases cancelled batch slots and isolates independent editor scopes", () => {
  const old = createCanvasCapacityBudget(), current = createCanvasCapacityBudget();
  old.reserve("batch", 499, 1);
  expect(current.canAdd(499, 1)).toBe(true);
  old.release("batch"); old.release("batch");
  expect(old.canAdd(499, 1)).toBe(true);
});
