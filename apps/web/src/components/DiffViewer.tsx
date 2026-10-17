import React, { useState, useMemo } from "react";
import { FileCode, ChevronLeft, ChevronRight } from "lucide-react";
import { TreeView, type TreeFileItem } from "./TreeView";

export interface DiffViewerProps {
  diffText: string | null;
  diffStat: string | null;
  className?: string;
}

interface DiffFile {
  oldPath: string;
  newPath: string;
  path: string;
  status: "NEW" | "DELETED" | "MODIFIED" | "RENAMED";
  isBinary?: boolean;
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

function extractHeaderPaths(headerLine: string): { oldPath: string; newPath: string } {
  // Check if paths are enclosed in quotes e.g. diff --git "a/path space" "b/path space"
  const quotedGitMatch = headerLine.match(/diff --git "a\/(.*?)" "b\/(.*?)"/);
  if (quotedGitMatch) {
    return { oldPath: quotedGitMatch[1], newPath: quotedGitMatch[2] };
  }
  const plainGitMatch = headerLine.match(/diff --git a\/(.*?)\s+b\/(.*)/);
  if (plainGitMatch) {
    return { oldPath: plainGitMatch[1], newPath: plainGitMatch[2] };
  }
  // Check --no-index /dev/null "path"
  const noIndexQuoted = headerLine.match(/diff --no-index (?:(?:"\/dev\/null")|\/dev\/null)\s+"(.*)"/);
  if (noIndexQuoted) {
    return { oldPath: "", newPath: noIndexQuoted[1] };
  }
  const noIndexPlain = headerLine.match(/diff --no-index (?:(?:"\/dev\/null")|\/dev\/null)\s+(\S+)/);
  if (noIndexPlain) {
    return { oldPath: "", newPath: noIndexPlain[1] };
  }
  const stripped = headerLine.replace(/^diff --(?:git|no-index)\s+/, "");
  const parts = stripped.split(" ");
  return {
    oldPath: parts[0]?.replace(/^a\//, "").replace(/^"/, "").replace(/"$/, "") || "",
    newPath: parts[1]?.replace(/^b\//, "").replace(/^"/, "").replace(/"$/, "") || "",
  };
}

export function parseUnifiedDiff(rawDiff: string, rawStat?: string | null): DiffFile[] {
  const files: DiffFile[] = [];

  if (rawDiff && rawDiff.trim()) {
    // Split on diff header boundaries
    const rawFiles = rawDiff.split(/(?=^diff --(?:git|no-index) )/m).filter(Boolean);

    for (const rawFile of rawFiles) {
      const lines = rawFile.split("\n");
      const headerLine = lines[0] || "";
      let { oldPath, newPath } = extractHeaderPaths(headerLine);

      let status: DiffFile["status"] = "MODIFIED";
      let isBinary = false;
      let additions = 0;
      let deletions = 0;
      const diffLines: DiffLine[] = [];

      let currentOldLine = 0;
      let currentNewLine = 0;

      for (let i = 1; i < lines.length; i++) {
        const line = lines[i];

        if (line.startsWith("rename from ")) {
          status = "RENAMED";
          oldPath = line.replace(/^rename from\s+/, "").trim().replace(/^"/, "").replace(/"$/, "");
        } else if (line.startsWith("rename to ")) {
          status = "RENAMED";
          newPath = line.replace(/^rename to\s+/, "").trim().replace(/^"/, "").replace(/"$/, "");
        } else if (line.startsWith("similarity index ")) {
          status = "RENAMED";
        } else if (line.startsWith("new file mode ")) {
          status = "NEW";
        } else if (line.startsWith("deleted file mode ")) {
          status = "DELETED";
        } else if (
          line.startsWith("Binary files ") ||
          line.startsWith("GIT binary patch") ||
          line.startsWith("literal ")
        ) {
          isBinary = true;
        } else if (line.startsWith("--- ")) {
          if (line.includes("/dev/null")) {
            status = "NEW";
          } else {
            const parsed = line
              .replace(/^---\s+/, "")
              .trim()
              .replace(/^"/, "")
              .replace(/"$/, "")
              .replace(/^[ab]\//, "")
              .trim();
            if (parsed && !oldPath) oldPath = parsed;
          }
        } else if (line.startsWith("+++ ")) {
          if (line.includes("/dev/null")) {
            status = "DELETED";
          } else {
            const parsed = line
              .replace(/^\+\+\+\s+/, "")
              .trim()
              .replace(/^"/, "")
              .replace(/"$/, "")
              .replace(/^[ab]\//, "")
              .trim();
            if (parsed) newPath = parsed;
          }
        } else if (line.startsWith("@@ ")) {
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

      const displayPath =
        status === "RENAMED" && oldPath && newPath && oldPath !== newPath
          ? `${oldPath} → ${newPath}`
          : newPath || oldPath || "unknown";

      files.push({
        oldPath,
        newPath,
        path: displayPath,
        status,
        isBinary,
        additions,
        deletions,
        lines: diffLines,
      });
    }
  }

  // Parse rawStat manifest fallback if available e.g. "Changed files (ignored files excluded):"
  if (rawStat && rawStat.includes("Changed files (ignored files excluded):")) {
    const manifestSection = rawStat.split("Changed files (ignored files excluded):")[1] || "";
    const manifestLines = manifestSection.split("\n\n")[0].split("\n").filter(Boolean);

    for (const mLine of manifestLines) {
      if (!mLine.includes("\t")) continue;
      const parts = mLine.split("\t");
      const statusCode = parts[0]?.trim() || "";
      const path1 = parts[1]?.trim() || "";
      const path2 = parts[2]?.trim() || "";

      let status: DiffFile["status"] = "MODIFIED";
      let oldPath = path1;
      let newPath = path1;
      let displayPath = path1;

      if (statusCode.startsWith("R")) {
        status = "RENAMED";
        oldPath = path1;
        newPath = path2;
        displayPath = `${path1} → ${path2}`;
      } else if (statusCode === "A") {
        status = "NEW";
        oldPath = "";
        newPath = path1;
      } else if (statusCode === "D") {
        status = "DELETED";
        oldPath = path1;
        newPath = "";
      }

      // Check if this file is already parsed from diff text
      const alreadyParsed = files.some(
        (f) => f.newPath === newPath || f.oldPath === oldPath || f.path === displayPath
      );

      if (!alreadyParsed && displayPath) {
        files.push({
          oldPath,
          newPath,
          path: displayPath,
          status,
          isBinary: true, // If listed in manifest but absent in diff, treat as binary or unrendered
          additions: 0,
          deletions: 0,
          lines: [],
        });
      }
    }
  }

  return files;
}

export const DiffViewer: React.FC<DiffViewerProps> = ({ diffText, diffStat, className = "" }) => {
  const files = useMemo(() => parseUnifiedDiff(diffText || "", diffStat), [diffText, diffStat]);
  const [selectedFileIdx, setSelectedFileIdx] = useState(0);
  const [fileListMode, setFileListMode] = useState<"tree" | "flat">("tree");

  const treeFiles = useMemo<TreeFileItem[]>(() => {
    return files.map((f, idx) => ({
      ...f,
      originalIndex: idx,
    }));
  }, [files]);

  const activeFile = files[selectedFileIdx] || files[0];

  if (files.length === 0) {
    return (
      <div className={`p-8 text-center text-[#8C887E] bg-[#161814] rounded-2xl border border-[#282B24] ${className}`}>
        <FileCode className="w-8 h-8 mx-auto mb-2.5 opacity-40 text-[#EDEBE6]" />
        <p className="text-sm font-medium text-[#EDEBE6]/80">No modified files to inspect</p>
        <p className="text-xs text-[#6E6B63] mt-1 font-mono">
          {diffStat ? diffStat : "Workspace diff evidence will appear here as Codex inspects and edits code."}
        </p>
      </div>
    );
  }

  return (
    <div className={`flex flex-col bg-[#161814] border border-[#282B24] rounded-2xl overflow-hidden font-mono text-xs ${className}`}>
      {/* File Navigation & Header matching Reference 02 / 03 */}
      <div className="flex items-center justify-between px-4 py-2.5 bg-[#131511] border-b border-[#282B24]">
        <div className="flex items-center gap-2.5 min-w-0">
          <FileCode className="w-4 h-4 text-[#D2F832] shrink-0" />
          <span className="font-bold text-[#EDEBE6] truncate max-w-[280px] sm:max-w-[400px]">
            {activeFile?.path}
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[10px] font-sans font-bold uppercase ${
              activeFile?.status === "NEW"
                ? "bg-[#103824] text-[#9fe3cc]"
                : activeFile?.status === "DELETED"
                ? "bg-[#381017] text-[#f49696]"
                : activeFile?.status === "RENAMED"
                ? "bg-amber-950/60 text-amber-300 border border-amber-500/20"
                : "bg-[#252820] text-[#8C887E]"
            }`}
          >
            {activeFile?.status}
          </span>
          {activeFile?.isBinary && (
            <span className="px-1.5 py-0.5 rounded text-[10px] font-sans font-bold bg-[#282C22] text-amber-400">
              BINARY
            </span>
          )}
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

          <div className="flex items-center gap-1 bg-[#1A1D16] border border-[#282B24] rounded-lg p-0.5 text-[#8C887E]">
            <span className="text-[11px] px-2 text-[#EDEBE6]">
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

      {/* Body: Binary Banner or Line-oriented Diff */}
      {activeFile?.isBinary ? (
        <div className="p-8 text-center text-[#8C887E] bg-[#0E100D] border-b border-[#282B24]/40 space-y-2">
          <FileCode className="w-8 h-8 mx-auto text-[#D2F832]/60" />
          <p className="text-sm font-semibold text-[#EDEBE6]">Binary file — diff not rendered inline</p>
          <p className="text-xs text-[#6E6B63] font-sans max-w-md mx-auto">
            This file is recorded in the retained workspace manifest. Binary patch data is preserved by the runtime.
          </p>
        </div>
      ) : activeFile?.lines && activeFile.lines.length > 0 ? (
        <div className="overflow-x-auto max-h-[460px] overflow-y-auto leading-relaxed select-text bg-[#0E100D]">
          <table className="w-full border-collapse">
            <tbody>
              {activeFile.lines.map((line, idx) => {
                if (line.type === "hunk-header") {
                  return (
                    <tr key={idx} className="bg-[#181A16] text-[#8C887E] select-none text-[11px]">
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
                    className={`border-b border-[#20231C]/60 transition-colors ${
                      isAdd
                        ? "bg-[#0d2a1b]/60 text-[#a3f3b8]"
                        : isDelete
                        ? "bg-[#2d0e14]/60 text-[#fca5a5]"
                        : "text-[#EDEBE6]/90 hover:bg-[#161814]/40"
                    }`}
                  >
                    {/* Old line number */}
                    <td className="w-10 pr-2 pl-3 text-right text-[#5A5C54] select-none text-[11px] align-top">
                      {line.oldLineNumber || ""}
                    </td>
                    {/* New line number */}
                    <td className="w-10 pr-3 text-right text-[#5A5C54] select-none text-[11px] align-top">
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
      ) : (
        <div className="p-8 text-center text-[#8C887E] bg-[#0E100D] border-b border-[#282B24]/40">
          <p className="text-xs text-[#6E6B63]">No line modifications to display for this file.</p>
        </div>
      )}

      {/* Changed Files Summary List matching Reference 02 / 03 & Bencho TreeView */}
      {files.length > 1 && (
        <div className="p-3 bg-[#131511] border-t border-[#282B24] select-none">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#8C887E]">
              Changed Files ({files.length})
            </span>
            <div className="flex items-center gap-1 bg-[#1A1D16] border border-[#282B24] rounded-lg p-0.5 text-[10px] font-mono">
              <button
                type="button"
                onClick={() => setFileListMode("tree")}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                  fileListMode === "tree" ? "bg-[#282C22] text-[#D2F832] font-bold" : "text-[#8C887E] hover:text-white"
                }`}
              >
                Tree
              </button>
              <button
                type="button"
                onClick={() => setFileListMode("flat")}
                className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                  fileListMode === "flat" ? "bg-[#282C22] text-[#D2F832] font-bold" : "text-[#8C887E] hover:text-white"
                }`}
              >
                Flat
              </button>
            </div>
          </div>

          {fileListMode === "tree" ? (
            <TreeView
              files={treeFiles}
              selectedIndex={selectedFileIdx}
              onSelectFile={setSelectedFileIdx}
              className="max-h-52 bg-[#0E100D] rounded-xl border border-[#20231C]"
            />
          ) : (
            <div className="space-y-1 max-h-52 overflow-y-auto">
              {files.map((file, idx) => (
                <button
                  key={`${file.path}-${idx}`}
                  type="button"
                  onClick={() => setSelectedFileIdx(idx)}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs transition-colors ${
                    idx === selectedFileIdx
                      ? "bg-[#282C22] text-[#D2F832] font-bold"
                      : "text-[#8C887E] hover:text-[#EDEBE6] hover:bg-[#1D201A]"
                  }`}
                >
                  <div className="flex items-center gap-2 truncate">
                    <span className="font-bold">
                      {file.status === "NEW" ? "+" : file.status === "DELETED" ? "-" : file.status === "RENAMED" ? "→" : "○"}
                    </span>
                    <span className="truncate">{file.path}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {file.isBinary && (
                      <span className="text-[9px] uppercase px-1 rounded bg-[#282C22] text-amber-400 font-sans">
                        bin
                      </span>
                    )}
                    <span
                      className={`text-[10px] uppercase font-sans ${
                        file.status === "RENAMED"
                          ? "text-amber-400 font-bold"
                          : file.status === "NEW"
                          ? "text-[#9fe3cc]"
                          : file.status === "DELETED"
                          ? "text-[#f49696]"
                          : "text-[#6E6B63]"
                      }`}
                    >
                      {file.status}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
