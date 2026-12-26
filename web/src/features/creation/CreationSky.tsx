import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { useUiTheme } from "../../app/ui/UiPreferencesProvider";
import { PaperBird } from "./PaperBird";
import { useAmbientPointer } from "./useAmbientPointer";
import "./creation-sky.css";

const motionKey = "ahabird.creation.motion-paused";
const stillQuery = "(prefers-reduced-motion: reduce), (forced-colors: active), (prefers-reduced-data: reduce)";

function readPaused() {
  try { return localStorage.getItem(motionKey) === "true"; }
  catch { return false; }
}

/** Only the welcome screen owns playback. The first frame stays behind the film
 * so loading, blocked autoplay and a failed media request share the same view. */
export function CreationSky() {
  const theme = useUiTheme();
  const source = theme === "dark" ? "/home/hero/blue-hour" : "/home/hero/sunrise";
  const surface = useRef<HTMLDivElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [paused, setPaused] = useState(readPaused);
  const [still, setStill] = useState(true);
  const [inView, setInView] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const running = !still && !paused && !blocked && inView;
  useAmbientPointer(surface, running);

  useEffect(() => {
    const element = surface.current;
    if (!element || !window.matchMedia) return;
    const preference = window.matchMedia(stillQuery);
    const connection = (navigator as Navigator & { connection?: EventTarget & { saveData?: boolean } }).connection;
    const updatePreference = () => setStill(preference.matches || !!connection?.saveData);
    let visible = typeof IntersectionObserver === "undefined";
    const updateVisibility = () => setInView(visible && !document.hidden);
    const observer = visible ? null : new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      updateVisibility();
    });
    updatePreference();
    updateVisibility();
    observer?.observe(element);
    preference.addEventListener?.("change", updatePreference);
    connection?.addEventListener?.("change", updatePreference);
    document.addEventListener("visibilitychange", updateVisibility);
    return () => {
      observer?.disconnect();
      preference.removeEventListener?.("change", updatePreference);
      connection?.removeEventListener?.("change", updatePreference);
      document.removeEventListener("visibilitychange", updateVisibility);
    };
  }, []);

  useEffect(() => {
    const film = video.current;
    if (!film || !running) return;
    let current = true;
    void film.play().catch(error => {
      if (!current) return;
      if (error.name === "NotAllowedError") setBlocked(true);
      else setFailed(source);
    });
    return () => { current = false; film.pause(); };
  }, [running, source]);

  function toggle() {
    const next = !paused && !blocked;
    setPaused(next);
    setBlocked(false);
    try { localStorage.setItem(motionKey, String(next)); }
    catch { /* The control still works for this visit without local storage. */ }
  }

  const label = paused || blocked ? "播放背景动效" : "暂停背景动效";
  return <>
    <div className="creation-sky" ref={surface} aria-hidden="true" data-running={running}>
      <div className="creation-sky__landscape">
        <img src={source + ".webp"} alt="" />
        {!still && failed !== source && <video key={source} ref={video} src={source + ".mp4"}
          muted loop playsInline disablePictureInPicture preload="none" onError={() => setFailed(source)} />}
      </div>
      <svg className="creation-sky__flock" viewBox="0 0 230 128" fill="currentColor">
        {[ [132, 10, .53], [66, 44, .76], [159, 57, .37], [93, 87, .36], [12, 79, .28] ].map(([x, y, scale]) =>
          <g key={x} transform={`translate(${x} ${y}) scale(${scale})`}>
            <path d="M0 6Q17 5 25 15Q29 5 52 0Q30 9 26 20L24 20Q19 11 0 6Z" />
          </g>)}
      </svg>
      <PaperBird />
    </div>
    {!still && <button type="button" className="creation-motion" aria-label={label} title={label} onClick={toggle}>
      {paused || blocked ? <Play size={13} fill="currentColor" /> : <Pause size={13} fill="currentColor" />}
    </button>}
  </>;
}
