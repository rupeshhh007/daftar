import { Link } from "react-router-dom";
import { ArrowUpRight } from "lucide-react";
import type { ProjectResponse } from "../types";
import { CopyField } from "./CopyField";
import { SubsectionArt } from "./SubsectionArt";

export function ProjectSettingsSheet({
  project,
}: {
  project: ProjectResponse | null;
}) {
  return (
    <div className="settings-layout subsection-enter">
      <div className="settings-sheet">
        <dl>
          <div>
            <dt>Project</dt>
            <dd>{project?.name || "No project selected"}</dd>
          </div>
          {project && (
            <>
              <div>
                <dt>Created</dt>
                <dd>
                  <time dateTime={project.created_at}>
                    {new Date(project.created_at).toLocaleDateString(
                      undefined,
                      { day: "numeric", month: "long", year: "numeric" },
                    )}
                  </time>
                </dd>
              </div>
              <div>
                <dt>Project ID</dt>
                <dd>
                  <CopyField value={project.id} label="Project ID" />
                </dd>
              </div>
            </>
          )}
          <div>
            <dt>Plan approval</dt>
            <dd className="policy-stamp">Required</dd>
          </div>
        </dl>
        <Link to="/app/build" className="subsection-link">
          Build settings <ArrowUpRight size={18} />
        </Link>
      </div>
      <SubsectionArt kind="controls" />
    </div>
  );
}
