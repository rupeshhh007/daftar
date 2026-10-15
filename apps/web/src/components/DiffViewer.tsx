import React, { useState, useMemo } from "react";
import { FileCode, ChevronLeft, ChevronRight } from "lucide-react";

export interface DiffViewerProps {
  diffText: string | null;
  diffStat: string | null;
  className?: string;
}

interface DiffFile {
  oldPath: string;
  newPath: string;
  path: string;
  status: "NEW" | "DELETED" | "MODIFIED";
  additions: number;
  deletions: number;
  lines: DiffLine[];
}

interface DiffLine {
  type: "add" | "delete" | "context" | "hunk-header";
  content: string;
  oldLineNumber?: number;
  newLineNumber?: number;
}

export function parseUnifiedDiff(rawDiff: string): DiffFile[] {
  if (!rawDiff || !rawDiff.trim()) return [];

  const files: DiffFile[] = [];
  const rawFiles = rawDiff.split(/^diff --git /m).filter(Boolean);

  for (const rawFile of rawFiles) {
    const lines = rawFile.split("\n");
    const headerLine = lines[0] || "";
    const paths = headerLine.split(" ");
    let oldPath = paths[0]?.replace(/^a\//, "") || "";
    let newPath = paths[1]?.replace(/^b\//, "") || "";

    let status: DiffFile["status"] = "MODIFIED";
    let additions = 0;
    let deletions = 0;
    const diffLines: DiffLine[] = [];

    let currentOldLine = 0;
    let currentNewLine = 0;

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i];

      if (line.startsWith("new file mode")) {
        status = "NEW";
      } else if (line.startsWith("deleted file mode")) {
        status = "DELETED";
      } else if (line.startsWith("--- ")) {
        if (line.includes("/dev/null")) {
          status = "NEW";
        } else {
          oldPath = line.replace(/^---\s+(a\/)?/, "").trim();
        }
      } else if (line.startsWith("+++ ")) {
        if (line.includes("/dev/null")) {
          status = "DELETED";
        } else {
          newPath = line.replace(/^\+\+\+\s+(b\/)?/, "").trim();
        }
      } else if (line.startsWith("@@ ")) {
        // Hunk header: @@ -oldStart,oldCount +newStart,newCount @@
        const match = line.match(/@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
        if (match) {
          currentOldLine = parseInt(match[1], 10);
          currentNewLine = parseInt(match[2], 10);
        }
        diffLines.push({
          type: "hunk-header",
          content: line,
        });
      } else if (line.startsWith("+")) {
        additions++;
        diffLines.push({
          type: "add",
          content: line.slice(1),
          newLineNumber: currentNewLine++,
        });
      } else if (line.startsWith("-")) {
        deletions++;
        diffLines.push({
          type: "delete",
          content: line.slice(1),
          oldLineNumber: currentOldLine++,
        });
      } else if (line.startsWith(" ")) {
        diffLines.push({
          type: "context",
          content: line.slice(1),
          oldLineNumber: currentOldLine++,
          newLineNumber: currentNewLine++,
        });
      }
    }

    const path = newPath || oldPath || "unknown";
    files.push({
      oldPath,
      newPath,
      path,
      status,
      additions,
      deletions,
      lines: diffLines,
    });
  }

  return files;
}

export const DiffViewer: React.FC<DiffViewerProps> = ({ diffText, diffStat, className = "" }) => {
  const files = useMemo(() => (diffText ? parseUnifiedDiff(diffText) : []), [diffText]);
  const [selectedFileIdx, setSelectedFileIdx] = useState(0);

  const activeFile = files[selectedFileIdx] || files[0];

  if (!diffText || files.length === 0) {
    return (
      <div className={`p-8 text-center text-[#8d93a5] bg-[#0c0e14] rounded-lg border border-[#1e2333] ${className}`}>
        <FileCode className="w-8 h-8 mx-auto mb-2.5 opacity-40 text-[#edebe6]" />
        <p className="text-sm font-medium text-[#edebe6]/80">No modified files to inspect</p>
        <p className="text-xs text-[#5a627a] mt-1">
          {diffStat ? diffStat : "Workspace diff evidence will appear here as Codex inspects and edits code."}
        </p>
      </div>
    );
  }

  return (
    <div className={`flex flex-col bg-[#0c0e14] border border-[#222738] rounded-lg overflow-hidden font-mono text-xs ${className}`}>
      {/* File Navigation & Header matching Reference 03 */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-[#141722] border-b border-[#222738]">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileCode className="w-4 h-4 text-[#d2f832] shrink-0" />
          <span className="font-bold text-[#edebe6] truncate max-w-[280px] sm:max-w-[400px]">
            {activeFile?.path}
          </span>
          <span className="px-1.5 py-0.5 rounded text-[10px] font-sans font-bold bg-[#1e2436] text-[#8d93a5] uppercase">
            {activeFile?.status}
          </span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1.5 text-[11px]">
            {activeFile?.additions > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-[#103824] text-[#9fe3cc] font-bold">
                +{activeFile.additions}
              </span>
            )}
            {activeFile?.deletions > 0 && (
              <span className="px-1.5 py-0.5 rounded bg-[#381017] text-[#f49696] font-bold">
                -{activeFile.deletions}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1 bg-[#1a1e2d] border border-[#262c3e] rounded p-0.5 text-[#8d93a5]">
            <span className="text-[11px] px-2 text-[#edebe6]">
              {selectedFileIdx + 1} / {files.length}
            </span>
            <button
              type="button"
              disabled={selectedFileIdx === 0}
              onClick={() => setSelectedFileIdx((prev) => Math.max(0, prev - 1))}
              className="p-1 hover:text-white disabled:opacity-30 transition-colors"
              title="Previous file"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={selectedFileIdx >= files.length - 1}
              onClick={() => setSelectedFileIdx((prev) => Math.min(files.length - 1, prev + 1))}
              className="p-1 hover:text-white disabled:opacity-30 transition-colors"
              title="Next file"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Line-oriented Diff Body */}
      <div className="overflow-x-auto max-h-[460px] overflow-y-auto leading-relaxed select-text">
        <table className="w-full border-collapse">
          <tbody>
            {activeFile?.lines.map((line, idx) => {
              if (line.type === "hunk-header") {
                return (
                  <tr key={idx} className="bg-[#121522] text-[#5a627a] select-none text-[11px]">
                    <td colSpan={3} className="px-4 py-1 italic font-mono">
                      {line.content}
                    </td>
                  </tr>
                );
              }

              const isAdd = line.type === "add";
              const isDelete = line.type === "delete";

              return (
                <tr
                  key={idx}
                  className={`border-b border-[#171a26]/40 transition-colors ${
                    isAdd
                      ? "bg-[#0d2a1b]/60 text-[#a3f3b8]"
                      : isDelete
                      ? "bg-[#2d0e14]/60 text-[#fca5a5]"
                      : "text-[#edebe6]/90 hover:bg-[#141722]/40"
                  }`}
                >
                  {/* Old line number */}
                  <td className="w-10 pr-2 pl-3 text-right text-[#4e5467] select-none text-[11px] align-top">
                    {line.oldLineNumber || ""}
                  </td>
                  {/* New line number */}
                  <td className="w-10 pr-3 text-right text-[#4e5467] select-none text-[11px] align-top">
                    {line.newLineNumber || ""}
                  </td>
                  {/* Sign + content */}
                  <td className="pr-4 py-0.5 whitespace-pre font-mono text-[12px] align-top">
                    <span className="inline-block w-4 text-center select-none font-bold">
                      {isAdd ? "+" : isDelete ? "-" : " "}
                    </span>
                    <span>{line.content}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Changed Files Summary List matching Reference 03 */}
      {files.length > 1 && (
        <div className="p-3 bg-[#11131c] border-t border-[#222738] select-none">
          <div className="text-[10px] font-bold uppercase tracking-wider text-[#8d93a5] mb-2">
            Changed Files ({files.length})
          </div>
          <div className="space-y-1">
            {files.map((file, idx) => (
              <button
                key={file.path}
                type="button"
                onClick={() => setSelectedFileIdx(idx)}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded text-xs transition-colors ${
                  idx === selectedFileIdx
                    ? "bg-[#1c2132] text-[#d2f832] font-bold"
                    : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#151926]"
                }`}
              >
                <div className="flex items-center gap-2 truncate">
                  <span className="font-bold">
                    {file.status === "NEW" ? "+" : file.status === "DELETED" ? "-" : "○"}
                  </span>
                  <span className="truncate">{file.path}</span>
                </div>
                <span className="text-[10px] uppercase text-[#5a627a] font-sans">
                  {file.status}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
