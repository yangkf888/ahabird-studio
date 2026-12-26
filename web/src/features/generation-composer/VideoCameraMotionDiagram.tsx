import type { VideoCameraMotionId } from "../prompt-shortcuts/video-camera-motions";

function Camera({ x = 24, y = 29, className = "" }: { x?: number; y?: number; className?: string }) {
  return (
    <g className={`motion-camera ${className}`} transform={`translate(${x} ${y})`}>
      <rect x="0" y="0" width="31" height="22" rx="5" />
      <path d="M31 6l14-6v22l-14-7" />
      <circle cx="13" cy="11" r="4" />
    </g>
  );
}

function Subject({ x = 112, y = 21, className = "" }: { x?: number; y?: number; className?: string }) {
  return (
    <g className={`motion-subject ${className}`} transform={`translate(${x} ${y})`}>
      <circle cx="0" cy="8" r="7" />
      <path d="M0 15v22M-10 24h20M-8 49L0 37l8 12" />
    </g>
  );
}

function ViewFrame({ x = 92, y = 16, width = 48, height = 54, className = "" }: {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  className?: string;
}) {
  return <rect className={`motion-frame ${className}`} x={x} y={y} width={width} height={height} rx="6" />;
}

function Arrow({ direction, className = "" }: {
  direction: "left" | "right" | "up" | "down";
  className?: string;
}) {
  const paths = {
    left: "M116 43H62M72 34l-11 9 11 9",
    right: "M44 43h54M88 34l11 9-11 9",
    up: "M80 69V20M70 30l10-11 10 11",
    down: "M80 17v49M70 56l10 11 10-11"
  };
  return <path className={`motion-arrow ${className}`} d={paths[direction]} />;
}

function Drone({ className = "" }: { className?: string }) {
  return (
    <g className={`motion-drone ${className}`}>
      <path d="M68 31h24M80 31v13M73 44h14M62 26h12M86 26h12M65 22v8M95 22v8" />
      <circle cx="65" cy="20" r="3" />
      <circle cx="95" cy="20" r="3" />
    </g>
  );
}

export function VideoCameraMotionDiagram({ id }: { id: VideoCameraMotionId }) {
  const content = (() => {
    switch (id) {
      case "fixed":
        return (
          <>
            <Camera />
            <Subject className="motion-subject--walking" />
            <path className="motion-lock" d="M72 31v-5a7 7 0 0114 0v5M70 31h18v15H70z" />
            <path className="motion-ground" d="M17 69h126" />
          </>
        );
      case "follow":
        return (
          <>
            <Camera className="motion-camera--follow" />
            <Subject x={102} className="motion-subject--follow" />
            <path className="motion-path" d="M18 68h122" />
            <Arrow direction="right" />
          </>
        );
      case "dolly-in":
        return (
          <>
            <Camera className="motion-camera--dolly-in" />
            <Subject />
            <path className="motion-path" d="M22 68h87" />
            <Arrow direction="right" />
          </>
        );
      case "dolly-out":
        return (
          <>
            <Camera x={64} className="motion-camera--dolly-out" />
            <Subject />
            <path className="motion-path" d="M20 68h89" />
            <Arrow direction="left" />
          </>
        );
      case "zoom-in":
        return (
          <>
            <Camera />
            <ViewFrame x={94} y={13} width={50} height={60} className="motion-frame--zoom-outer" />
            <ViewFrame x={105} y={25} width={28} height={36} className="motion-frame--zoom-inner" />
            <path className="motion-crosshair" d="M119 34v18M110 43h18" />
          </>
        );
      case "zoom-out":
        return (
          <>
            <Camera />
            <ViewFrame x={94} y={13} width={50} height={60} className="motion-frame--zoom-outer" />
            <ViewFrame x={105} y={25} width={28} height={36} className="motion-frame--zoom-out" />
            <path className="motion-crosshair" d="M119 34v18M110 43h18" />
          </>
        );
      case "dolly-zoom":
        return (
          <>
            <Camera className="motion-camera--dolly-zoom" />
            <Subject />
            <ViewFrame x={94} y={10} width={38} height={63} className="motion-frame--dolly-zoom" />
            <path className="motion-background" d="M82 14l13 15M82 72l13-15M146 14l-13 15M146 72l-13-15" />
          </>
        );
      case "orbit":
        return (
          <>
            <Subject x={80} y={21} />
            <path className="motion-path motion-path--orbit" d="M30 45c4-27 27-38 50-38s46 11 50 38c-4 27-27 36-50 36S34 72 30 45z" />
            <Camera x={20} y={33} className="motion-camera--orbit" />
          </>
        );
      case "tilt-up":
      case "tilt-down":
        return (
          <>
            <Camera x={31} y={35} />
            <g className={`motion-view motion-view--${id}`}>
              <path d="M76 46l62-26v52z" />
              <path className="motion-path" d="M92 66c17-3 27-13 31-29" />
            </g>
            <Arrow direction={id === "tilt-up" ? "up" : "down"} />
          </>
        );
      case "pan-left":
      case "pan-right":
        return (
          <>
            <Camera x={57} y={32} />
            <g className={`motion-view motion-view--${id}`}>
              <path d="M54 42L13 20v44zM102 42l42-22v44z" />
            </g>
            <Arrow direction={id === "pan-left" ? "left" : "right"} />
          </>
        );
      case "pedestal-up":
      case "pedestal-down":
        return (
          <>
            <Camera x={58} y={32} className={`motion-camera--${id}`} />
            <path className="motion-path" d="M48 72h64M80 70V17" />
            <Arrow direction={id === "pedestal-up" ? "up" : "down"} />
          </>
        );
      case "truck-left":
      case "truck-right":
        return (
          <>
            <Camera x={58} y={30} className={`motion-camera--${id}`} />
            <path className="motion-path" d="M18 66h124" />
            <Arrow direction={id === "truck-left" ? "left" : "right"} />
          </>
        );
      case "spiral-rise":
      case "spiral-descend":
        return (
          <>
            <Subject x={80} y={25} />
            <path className="motion-path motion-path--spiral" d={id === "spiral-rise"
              ? "M25 67c13 12 97 12 110-4 12-14-7-27-37-27-30 0-49 11-38 23 10 11 54 9 55-3 1-8-16-13-32-10"
              : "M25 20c13-12 97-12 110 4 12 14-7 27-37 27-30 0-49-11-38-23 10-11 54-9 55 3 1 8-16 13-32 10"} />
            <Camera x={18} y={id === "spiral-rise" ? 53 : 8} className={`motion-camera--${id}`} />
            <Arrow direction={id === "spiral-rise" ? "up" : "down"} />
          </>
        );
      case "roll":
        return (
          <>
            <g className="motion-roll">
              <ViewFrame x={47} y={12} width={66} height={62} />
              <path className="motion-horizon" d="M53 52l17-15 17 10 20-21M53 61h54" />
            </g>
            <path className="motion-path" d="M33 57c-14-24 4-49 29-51M51 4l12 2-6 11" />
          </>
        );
      case "pov":
        return (
          <>
            <g className="motion-pov">
              <path className="motion-horizon" d="M17 62l27-18 20 8 22-26 25 23 18-9 14 22" />
              <circle cx="80" cy="42" r="14" />
              <path d="M80 20v12M80 52v12M58 42h12M90 42h12" />
            </g>
            <path className="motion-path" d="M80 75V57M72 65l8-9 8 9" />
          </>
        );
      case "drone":
        return (
          <>
            <Drone className="motion-drone--flight" />
            <path className="motion-landscape" d="M15 72l24-18 18 10 28-29 23 18 17-11 20 30" />
            <path className="motion-path" d="M22 35c31 14 69 13 115-8" />
          </>
        );
      case "high-aerial":
        return (
          <>
            <Drone className="motion-drone--aerial" />
            <g className="motion-map">
              <path d="M16 70l28-20 24 14 29-24 47 30M34 68V50M118 68V54" />
              <rect x="68" y="52" width="18" height="13" rx="2" />
            </g>
            <path className="motion-path" d="M80 38v29M72 57l8 10 8-10" />
          </>
        );
      case "handheld":
        return (
          <>
            <g className="motion-handheld">
              <ViewFrame x={41} y={12} width={78} height={62} />
              <Camera x={58} y={31} />
            </g>
            <path className="motion-shake" d="M26 22c8-10 13 9 21-2M25 62c9-11 14 10 22-2M119 20c7 9 12-7 17 2M120 63c7-9 12 7 17-2" />
          </>
        );
    }
  })();

  return (
    <svg
      className="video-camera-motion-picker__diagram"
      data-motion={id}
      viewBox="0 0 160 86"
      aria-hidden="true"
    >
      {content}
    </svg>
  );
}
