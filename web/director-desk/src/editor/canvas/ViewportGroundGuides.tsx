import { Grid, Line } from "@react-three/drei";
import { memo, useMemo } from "react";
import { DoubleSide } from "three";

const GRID_ELEVATION = 0.002;
const AXIS_ELEVATION = 0.005;
const AXIS_EXTENT = 80;
const HIDE_FROM_VIEWPORT_CAPTURE_KEY = "hideFromViewportCapture";
const captureOnlyUserData = { [HIDE_FROM_VIEWPORT_CAPTURE_KEY]: true };

type ViewportGroundGuidesProps = {
  groundHeight: number;
};

export const ViewportGroundGuides = memo(function ViewportGroundGuides({ groundHeight }: ViewportGroundGuidesProps) {
  const gridHeight = groundHeight + GRID_ELEVATION;
  const axisHeight = groundHeight + AXIS_ELEVATION;
  const xAxisPoints = useMemo<Array<[number, number, number]>>(() => [
    [-AXIS_EXTENT, axisHeight, 0],
    [AXIS_EXTENT, axisHeight, 0],
  ], [axisHeight]);
  const zAxisPoints = useMemo<Array<[number, number, number]>>(() => [
    [0, axisHeight, -AXIS_EXTENT],
    [0, axisHeight, AXIS_EXTENT],
  ], [axisHeight]);

  return (
    <>
      <Grid
        cellThickness={0}
        fadeDistance={80}
        infiniteGrid
        position={[0, gridHeight, 0]}
        sectionColor="#2A4065"
        side={DoubleSide}
        userData={captureOnlyUserData}
      />
      <Line
        color="#A74652"
        depthWrite={false}
        lineWidth={1}
        opacity={0.78}
        points={xAxisPoints}
        transparent
        userData={captureOnlyUserData}
      />
      <Line
        color="#315F9F"
        depthWrite={false}
        lineWidth={1}
        opacity={0.86}
        points={zAxisPoints}
        transparent
        userData={captureOnlyUserData}
      />
    </>
  );
});
