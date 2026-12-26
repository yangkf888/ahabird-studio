import { render, screen } from "@testing-library/react";
import { DoubleSide } from "three";
import { vi } from "vitest";

vi.mock("@react-three/drei", () => ({
  Grid: ({ position, side }: { position?: [number, number, number]; side?: number }) => (
    <div data-position={JSON.stringify(position)} data-side={String(side)} data-testid="viewport-grid" />
  ),
  Line: ({ color, points }: { color?: string; points?: Array<[number, number, number]> }) => (
    <div data-color={color} data-points={JSON.stringify(points)} data-testid="viewport-axis" />
  ),
}));

import { ViewportGroundGuides } from "./ViewportGroundGuides";

it("renders a double-sided grid that remains visible below the ground", () => {
  render(<ViewportGroundGuides groundHeight={1.5} />);

  expect(screen.getByTestId("viewport-grid").getAttribute("data-side")).toBe(String(DoubleSide));
  expect(screen.getByTestId("viewport-grid").getAttribute("data-position")).toBe("[0,1.502,0]");
});

it("renders red X and blue Z world axes across the character origin", () => {
  render(<ViewportGroundGuides groundHeight={0} />);

  const [xAxis, zAxis] = screen.getAllByTestId("viewport-axis");
  expect(xAxis.getAttribute("data-color")).toBe("#A74652");
  expect(xAxis.getAttribute("data-points")).toBe("[[-80,0.005,0],[80,0.005,0]]");
  expect(zAxis.getAttribute("data-color")).toBe("#315F9F");
  expect(zAxis.getAttribute("data-points")).toBe("[[0,0.005,-80],[0,0.005,80]]");
});
