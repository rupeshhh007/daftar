import { diffLines } from "diff";
import { useMemo, useEffect, useState, useRef } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowRight, FileCode2, MessageSquarePlus } from "lucide-react";
import {
  teamBuildApi,
  type TeamBuild,
  type PlanTaskProgress,
  type CriterionProgress,
} from "../api/teamBuildClient";
import { taskCollaborationApi } from "../api/taskCollaborationClient";
import type { PlanResponse, PlanTaskResponse } from "../types";
import "./review.css";

type Change = TeamBuild["changes"][number];
export function compareChanges(current: Change[], previous: Change[] = []) {
  const now = new Map(current.map((c) => [c.path, c]));
  const then = new Map(previous.map((c) => [c.path, c]));
  return [...new Set([...now.keys(), ...then.keys()])].map((path) => {
    const a = then.get(path),
      b = now.get(path);
    const before = a ? a.after : b!.before,
      after = b ? b.after : a!.before;
    const status =
      before === after
        ? "Unchanged"
        : before === null
          ? "Added"
          : after === null
            ? "Deleted"
            : "Modified";
    return { path, before, after, status, restored: !b };
  });
}
function SourceDelta({ before, after }: Pick<Change, "before" | "after">) {
  const changes = useMemo(
    () =>
      diffLines(before ?? "", after ?? "", {
        timeout: 65,
        maxEditLength: 1200,
      }),
    [before, after],
  );
  if (before === after) return <p>No changes since this revision.</p>;
  if (!changes)
    return (
      <details>
        <summary>Large edit · View before and after</summary>
        <pre tabIndex={0}>
          <del>{before}</del>
          <ins>{after}</ins>
        </pre>
      </details>
    );
  if (!changes.length)
    return <p>{before === null ? "Empty file added" : "Empty file removed"}</p>;
  return (
    <pre tabIndex={0} aria-label="Source changes">
      {changes.map((part, index) => {
        const Tag = part.added ? "ins" : part.removed ? "del" : "span";
        const lines = part.value.replace(/\n$/, "").split("\n");
        const prefix = part.added ? "+ " : part.removed ? "− " : "  ";
        const visible =
          Tag === "span" && lines.length > 8
            ? [
                ...(index ? lines.slice(0, 3) : []),
                "… " +
                  (lines.length -
                    (index ? 3 : 0) -
                    (index === changes.length - 1 ? 0 : 3)) +
                  " unchanged lines …",
                ...(index === changes.length - 1 ? [] : lines.slice(-3)),
              ]
            : lines;
        return (
          <Tag key={index}>
            {visible.map((line) => prefix + line).join("\n")}
          </Tag>
        );
      })}
    </pre>
  );
}
type Props = {
  plan: PlanResponse;
  progress: PlanTaskProgress;
  savedDraft: React.MutableRefObject<{
    buildId: string;
    text: string;
    task: string;
  }>;
  canReview: boolean;
  onReview: (task: PlanTaskResponse, c: CriterionProgress) => void;
};
export function ReviewDesk({
  savedDraft,
  plan,
  progress,
  canReview,
  onReview,
}: Props) {
  const [query] = useSearchParams();
  const [build, setBuild] = useState<TeamBuild>();
  const [prior, setPrior] = useState<TeamBuild>();
  const [base, setBase] = useState("");
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState(false);
  const [path, setPath] = useState("");
  const [filter, setFilter] = useState("all");
  const [draft, setDraft] = useState(savedDraft.current.text);
  const [staleDraft, setStaleDraft] = useState(
    Boolean(
      savedDraft.current.text &&
      savedDraft.current.buildId !== progress.build_id,
    ),
  );
  const [target, setTarget] = useState(savedDraft.current.task);
  const [posting, setPosting] = useState(false);
  const [feedback, setFeedback] = useState("");
  const request = useRef({ body: "", id: "", task: "" });
  const buildId = progress.build_id!;
  useEffect(() => {
    let live = true;
    setError(false);
    const id = base || buildId;
    void teamBuildApi
      .get(id)
      .then((value) => {
        if (!live) return;
        if (
          value.id !== id ||
          value.plan_id !== plan.id ||
          value.state !== "REVIEW"
        )
          throw Error();
        if (base) setPrior(value);
        else setBuild(value);
      })
      .catch(() => {
        if (live) setError(true);
      });
    return () => {
      live = false;
    };
  }, [buildId, plan.id, base, retry]);
  const criteria = plan.tasks.flatMap((task) =>
    (progress.tasks.find((t) => t.task_id === task.id)?.criteria ?? []).map(
      (c) => ({ task, c, open: !["REVIEWED", "VERIFIED"].includes(c.status) }),
    ),
  );
  const requested = criteria.find(
    ({ task, c }) =>
      task.id === query.get("task") &&
      String(c.index) === query.get("criterion") &&
      query.get("build") === buildId,
  );
  const focus = requested?.open
    ? requested
    : criteria.find((item) => item.open);
  const compare = base && prior?.id === base ? prior : undefined;
  const mismatch =
    compare &&
    (compare.base_commit !== build?.base_commit ||
      !compare.base_commit ||
      compare.repository_name !== build?.repository_name);
  const files = compareChanges(
    build?.changes ?? [],
    mismatch ? undefined : compare?.changes,
  )
    .map((file) => {
      const links = criteria.filter(({ c }) => c.files?.includes(file.path));
      return {
        ...file,
        links,
        rank: file.restored
          ? 3
          : !links.length
            ? 0
            : links.some((l) => l.open)
              ? 1
              : 2,
      };
    })
    .sort((a, b) => a.rank - b.rank);
  const shown = files.filter((f) =>
    filter === "open"
      ? f.rank < 2
      : filter === "changed"
        ? f.status !== "Unchanged"
        : true,
  );
  const file =
    shown.find((f) => f.path === path) ??
    shown.find((f) => focus && f.links.includes(focus)) ??
    shown[0];
  const taskId =
    target || file?.links[0]?.task.id || focus?.task.id || plan.tasks[0]?.id;
  useEffect(() => {
    if (!staleDraft)
      savedDraft.current = { text: draft, task: draft ? taskId : "", buildId };
  }, [draft, taskId, buildId, staleDraft, savedDraft]);
  const updated = query.has("build") && query.get("build") !== buildId;
  async function post() {
    if (staleDraft || !taskId || posting || !draft.trim()) return;
    const body = "Patch " + buildId + "\n" + draft.trim();
    if (request.current.body !== body || request.current.task !== taskId)
      request.current = { body, id: crypto.randomUUID(), task: taskId };
    setPosting(true);
    try {
      await taskCollaborationApi.comment(taskId, body, request.current.id);
      setFeedback("Posted to task discussion.");
      setDraft("");
      request.current = { body: "", id: "", task: "" };
    } catch {
      setFeedback("Couldn’t post. Your draft is still here. Try again.");
    } finally {
      setPosting(false);
    }
  }
  return (
    <section className="review-desk" aria-label="Review desk">
      <header>
        <h2>Review desk</h2>
        <small>
          {criteria.filter((l) => l.open).length} of {criteria.length} criteria
          pending
        </small>
      </header>
      {updated && (
        <p role="status">
          This patch has changed. You’re viewing the latest attempt.
        </p>
      )}
      {focus && (
        <p className="review-focus">
          Task {focus.task.ordinal} · Criterion {focus.c.index + 1} —{" "}
          {focus.task.acceptance_criteria[focus.c.index]}{" "}
          <button
            disabled={
              !canReview ||
              !build ||
              error ||
              !!mismatch ||
              !!(base && !compare)
            }
            onClick={() => onReview(focus.task, focus.c)}
          >
            {focus.open ? "Verify criterion" : "Reopen criterion"}
          </button>
        </p>
      )}
      {build && (
        <div className="desk-tools">
          <label>
            Compare with{" "}
            <select
              value={base}
              onChange={(e) => {
                setBase(e.target.value);
                setPath("");
                setFilter("all");
                setError(false);
              }}
            >
              <option value="">
                Base · {build.base_commit?.slice(0, 7) || "original"}
              </option>
              {build.last_reviewed_build_id && (
                <option value={build.last_reviewed_build_id}>
                  My last review · {build.last_reviewed_build_id.slice(0, 7)}
                </option>
              )}
              {build.previous_build_id &&
                build.previous_build_id !== build.last_reviewed_build_id && (
                  <option value={build.previous_build_id}>
                    Previous patch · {build.previous_build_id.slice(0, 7)}
                  </option>
                )}
            </select>
          </label>
          <select
            aria-label="Filter files"
            value={filter}
            onChange={(e) => {
              setPath("");
              setFilter(e.target.value);
            }}
          >
            <option value="all">All files ({files.length})</option>
            <option value="open">
              Open questions ({files.filter((f) => f.rank < 2).length})
            </option>
            {base && <option value="changed">Changes only</option>}
          </select>
        </div>
      )}
      {error ? (
        <p role="alert">
          Couldn’t load patch.{" "}
          <button onClick={() => setRetry((n) => n + 1)}>Retry</button>
        </p>
      ) : !build || (base && !compare) ? (
        <p role="status">Loading patch…</p>
      ) : mismatch ? (
        <p role="alert">
          Repository base changed. Compare with the current base to avoid mixing
          revisions.
        </p>
      ) : !file ? (
        <p>No matching files.</p>
      ) : (
        <div className="desk-split">
          <nav aria-label="Files to inspect">
            {shown.map((f) => (
              <button
                key={f.path}
                aria-pressed={file.path === f.path}
                onClick={() => setPath(f.path)}
              >
                <small>
                  {f.status} ·{" "}
                  {["Check scope", "Pending", "Reviewed", "Restored"][f.rank]}
                </small>
                {f.path}
              </button>
            ))}
          </nav>
          <article>
            <h3>
              <FileCode2 size={18} />
              {file.path}
            </h3>
            {file.restored ? (
              <p>This change was dropped. The base version is restored.</p>
            ) : !file.links.length ? (
              <p>
                No linked criterion. Check whether this file belongs in the
                patch.
              </p>
            ) : (
              file.links.map(({ task, c, open }) => (
                <div key={task.id + c.index} className="desk-proof">
                  <small>
                    Task {task.ordinal}.{c.index + 1} ·{" "}
                    {c.status === "VERIFIED"
                      ? "Owner verified"
                      : c.status === "REVIEWED"
                        ? "Agent reviewed"
                        : c.status.replaceAll("_", " ")}
                  </small>
                  <p>{task.acceptance_criteria[c.index]}</p>
                  {(c.evidence || c.note) && (
                    <details>
                      <summary>Evidence & notes</summary>
                      {c.evidence || c.note}
                    </details>
                  )}
                  {canReview && (
                    <button onClick={() => onReview(task, c)}>
                      {open ? "Verify" : "Reopen"}
                    </button>
                  )}
                </div>
              ))
            )}
            <SourceDelta
              key={file.path + base}
              before={file.before}
              after={file.after}
            />
            <footer>
              <button
                disabled={
                  staleDraft ||
                  posting ||
                  draft.length + file.path.length > 3890
                }
                onClick={() => {
                  setDraft(
                    (old) => old + (old ? "\n" : "") + file.path + " — ",
                  );
                  if (!draft) setTarget(taskId);
                  setFeedback("");
                  document.getElementById("desk-note")?.focus();
                }}
              >
                <MessageSquarePlus size={15} /> Add to feedback
              </button>
              {shown.length > 1 && (
                <button
                  onClick={() =>
                    setPath(
                      shown[(shown.indexOf(file) + 1) % shown.length].path,
                    )
                  }
                >
                  Next file <ArrowRight size={15} />
                </button>
              )}
            </footer>
          </article>
        </div>
      )}
      {!!plan.tasks.length && (
        <div className="desk-feedback">
          <label htmlFor="desk-note">Task feedback</label>
          {staleDraft && (
            <p role="alert">
              This draft refers to an earlier patch. Check it against the latest
              changes before posting.{" "}
              <button onClick={() => setStaleDraft(false)}>
                Use draft for current patch
              </button>
            </p>
          )}
          <textarea
            id="desk-note"
            disabled={posting || staleDraft}
            rows={2}
            maxLength={3900}
            placeholder="What should change, and why?"
            value={draft}
            onChange={(e) => {
              if (!draft) setTarget(taskId);
              setDraft(e.target.value);
              setFeedback("");
            }}
          />
          <footer>
            <select
              aria-label="Feedback task"
              disabled={posting || staleDraft}
              value={taskId}
              onChange={(e) => setTarget(e.target.value)}
            >
              {plan.tasks.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.ordinal}. {t.title}
                </option>
              ))}
            </select>
            <button
              disabled={staleDraft || posting || !draft.trim()}
              onClick={() => void post()}
            >
              {posting ? "Posting…" : "Post to task"}
            </button>
          </footer>
          <span role="status">{feedback}</span>
        </div>
      )}
    </section>
  );
}
