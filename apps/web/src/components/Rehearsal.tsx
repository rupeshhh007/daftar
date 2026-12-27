import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Copy, Minus, Monitor, Plus, Smartphone, Tablet, X } from "lucide-react";
import { verificationApi, type Verification } from "../api/verificationClient";
import { StudioDialog } from "./StudioDialog";
import "./rehearsal.css";

type Capture = NonNullable<Verification["artifacts"]>[number];
export type EarlierAttempt = { build_id: string; verification_id?: string | null; iteration: number };
type Finding = { title: string; passed: boolean; detail: string; selector?: string };

function findings(run: Verification, label: string): Finding[] {
  const checks: Finding[] = [];
  const frame = run.checks.flatMap(check => check.viewports ?? []).find(row => row.label === label);
  if (frame) {
    checks.push(
      { title: "Page response", passed: frame.status >= 200 && frame.status < 400, detail: frame.status ? "HTTP " + frame.status : "No HTTP response" },
      { title: "Horizontal fit", passed: !frame.overflow, detail: frame.overflow ? "Content extends beyond the viewport." : "No horizontal overflow detected." },
      { title: "Page errors", passed: frame.error_count === 0, detail: "Uncaught errors during page load · " + frame.error_count },
    );
  }
  for (const probe of run.checks.flatMap(check => check.browser_results ?? [])) {
    if (probe.viewport !== label) continue;
    const keys = probe.kind === "keyboard" ? " · Tab " + probe.forward_tabs + " · Shift+Tab " + probe.reverse_tabs : "";
    checks.push({
      title: probe.name + (probe.kind === "keyboard" ? " · Keyboard" : " · Visibility"),
      passed: probe.status === "PASSED",
      detail: [probe.route, probe.theme, probe.detail + keys].join(" · "),
      selector: probe.selector,
    });
  }
  return checks;
}

export function initialCapture(run: Verification) {
  const frames = [...(run.artifacts ?? [])].sort((a, b) => a.width - b.width);
  return frames.find(item => findings(run, item.label).some(row => !row.passed)) ?? frames[0];
}

function Inspector({ run, capture, iteration }: { run: Verification; capture: Capture; iteration?: number }) {
  const rows = findings(run, capture.label);
  const failures = rows.filter(row => !row.passed);
  const [copy, setCopy] = useState<"idle" | "done" | "manual">("idle");
  const notes = [
    "Reproduce and fix these browser failures at " + capture.width + "px. Recheck after the fix.",
    "Patch " + run.patch_digest + " · Verification " + run.id,
    ...failures.map(row => [row.title, row.detail, row.selector].filter(Boolean).join(" — ")),
  ].join("\n");
  async function copyNotes() {
    try { await navigator.clipboard.writeText(notes); setCopy("done"); }
    catch { setCopy("manual"); }
  }
  return <aside aria-label="Browser checks">
    <div className="rh-meta">{iteration && <>Attempt {iteration} · </>}/ · {capture.width} px · Chromium</div>
    {rows.length ? rows.map((row, i) => <details key={i} open={!row.passed} className={row.passed ? "" : "rh-failed"}>
      <summary>{row.passed ? <Check aria-label="Passed" /> : <X aria-label="Failed" />}<span>{row.title}</span><ChevronDown size={16} /></summary>
      <p>{row.detail}</p>{row.selector && <code>{row.selector}</code>}
    </details>) : <p>No individual check results were saved for this width.</p>}
    {!!failures.length && <button className="rh-copy" onClick={() => void copyNotes()}><Copy size={16} />{copy === "done" ? "Notes copied" : "Copy repair notes"}</button>}
    {copy === "manual" && <textarea aria-label="Repair notes" readOnly value={notes} onFocus={e => e.currentTarget.select()} />}
    <small>External services were blocked during capture.</small>
  </aside>;
}

function Frame({ run, capture, zoom, title }: { run: Verification; capture: Capture; zoom: number | null; title: string }) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [retry, setRetry] = useState(0);
  return <figure>
    {title && <figcaption>{title}</figcaption>}
    {state === "failed" ? <p role="alert">Capture unavailable. <button onClick={() => { setRetry(n => n + 1); setState("loading"); }}>Retry</button></p> :
      <>{state === "loading" && <p role="status">Loading capture…</p>}
      <img key={retry} src={verificationApi.artifactUrl(run.id, capture.id)} alt={capture.label + " isolated rendering"}
        style={{ width: zoom ? capture.width * zoom / 100 + "px" : "100%", maxWidth: zoom ? "none" : capture.width + "px", visibility: state === "ready" ? "visible" : "hidden" }}
        onLoad={() => setState("ready")} onError={() => setState("failed")} /></>}
  </figure>;
}

export function Rehearsal({ run, initial, previous, iteration, onClose }: {
  run: Verification; initial: Capture; previous?: EarlierAttempt; iteration?: number; onClose: () => void;
}) {
  const [capture, setCapture] = useState(initial);
  const [zoom, setZoom] = useState<number | null>(null);
  const [baseline, setBaseline] = useState<Verification | null>(null);
  const [loading, setLoading] = useState(!!previous?.verification_id);
  const [compare, setCompare] = useState(() => window.innerWidth > 800);
  const canvas = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState<number | null>(null);
  useEffect(() => {
    if (!canvas.current || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => setAvailable(entry.contentRect.width));
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    let active = true;
    const id = previous?.verification_id;
    setBaseline(null);
    setLoading(!!id);
    if (id) void verificationApi.get(id).then(result => {
      if (active && result.id === id && result.build_id === previous?.build_id && result.id !== run.id) setBaseline(result);
    }).catch(() => { /* The current capture remains usable without a baseline. */ })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [previous?.verification_id, previous?.build_id, run.id]);
  const before = baseline?.artifacts?.find(item => item.width === capture.width && item.label === capture.label);
  const paired = !!before && compare;
  const fit = available ? Math.min(100, (paired ? (available - 24) / 2 : available) * 100 / capture.width) : 100;
  const scale = zoom ?? Math.round(fit);
  function changeZoom(direction: number) {
    const step = scale < 50 ? 10 : 25;
    setZoom(Math.max(10, Math.min(200, scale + direction * step)));
  }
  return createPortal(<StudioDialog label="Rehearsal" className="rh-dialog" onClose={onClose}>
    <header><h2>Rehearsal</h2>
      <div className="rh-group" role="group" aria-label="Screen size">
        {[...(run.artifacts ?? [])].sort((a,b) => a.width-b.width).map(item => {
          const Icon = item.label === "Mobile" ? Smartphone : item.label === "Tablet" ? Tablet : Monitor;
          return <button key={item.id} aria-pressed={item.id === capture.id} onClick={() => { setCapture(item); setZoom(null); if (canvas.current) canvas.current.scrollTop = canvas.current.scrollLeft = 0; }}>
            <Icon size={17} />{item.label}{findings(run, item.label).some(row => !row.passed) && <i aria-label="Failed checks" />}
          </button>;
        })}
      </div>
      <button aria-label="Close rehearsal" onClick={onClose}><X /></button>
    </header>
    <div className="rh-stage">
      <div className="rh-scroll" ref={canvas} tabIndex={0} aria-label="Scrollable captures">
        <div className="rh-frames" style={{ gridTemplateColumns: paired ? "repeat(2, minmax(0,1fr))" : "minmax(0,1fr)", width: zoom ? (paired ? capture.width * scale / 50 + 24 : capture.width * scale / 100) + "px" : undefined }}>
          {paired && baseline && <Frame key={before.id} run={baseline} capture={before} zoom={zoom} title={"Attempt " + previous?.iteration} />}
          <Frame key={capture.id} run={run} capture={capture} zoom={zoom} title={iteration ? "Attempt " + iteration : ""} />
        </div>
      </div>
      <div className="rh-tools">
        {before ? <button aria-pressed={compare} onClick={() => { setCompare(v => !v); setZoom(null); }}>Compare</button> :
          previous?.verification_id && <small>{loading ? "Loading comparison…" : "No earlier capture available"}</small>}
        <div className="rh-group" role="group" aria-label="Image zoom">
          <button aria-label="Zoom out" disabled={scale <= 10} onClick={() => changeZoom(-1)}><Minus size={16} /></button>
          <button aria-label="Reset zoom" title="Fit to width" onClick={() => setZoom(null)}>{zoom ? zoom + "%" : "Fit"}</button>
          <button aria-label="Zoom in" disabled={scale >= 200} onClick={() => changeZoom(1)}><Plus size={16} /></button>
        </div>
      </div>
    </div>
    <Inspector iteration={iteration} key={capture.id} run={run} capture={capture} />
  </StudioDialog>, document.body);
}
