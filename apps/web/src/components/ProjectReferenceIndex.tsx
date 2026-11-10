import { Link } from "react-router-dom";
import { ArrowUpRight, ChevronDown, Folder } from "lucide-react";
import { SubsectionArt } from "./SubsectionArt";

const references = [
  {
    title: "Contracts",
    path: "packages/contracts/src/index.ts",
    type: "TS",
    description: "Shared API types generated from the OpenAPI schema.",
  },
  {
    title: "Office",
    path: "packages/office-scene/src/index.ts",
    type: "TS",
    description:
      "The office renderer and its accessible fallback, driven by project events.",
  },
  {
    title: "Architecture",
    path: "docs/architecture.md",
    type: "MD",
    description:
      "The app architecture, data model, event ordering and approval workflow.",
  },
];

export function ProjectReferenceIndex() {
  return (
    <div className="reference-layout subsection-enter">
      <section className="reference-index" aria-label="Repository references">
        {references.map((reference, index) => (
          <details className="reference-entry" key={reference.path}>
            <summary>
              <span className="reference-number">0{index + 1}</span>
              <Folder size={29} strokeWidth={1.5} />
              <span className="reference-name">{reference.title}</span>
              <span className="reference-type">{reference.type}</span>
              <ChevronDown size={18} />
            </summary>
            <div className="reference-body">
              <code>{reference.path}</code>
              <p>{reference.description}</p>
            </div>
          </details>
        ))}
        <Link className="subsection-link" to="/app/build">
          Open build <ArrowUpRight size={18} />
        </Link>
      </section>
      <SubsectionArt kind="folio" />
    </div>
  );
}
