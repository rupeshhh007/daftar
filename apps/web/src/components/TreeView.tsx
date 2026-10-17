import React, { useState, useMemo } from "react";
import { Folder, FolderOpen, ChevronRight, ChevronDown } from "lucide-react";

export interface TreeFileItem {
  path: string;
  oldPath?: string;
  newPath?: string;
  status: "NEW" | "DELETED" | "MODIFIED" | "RENAMED";
  isBinary?: boolean;
  additions: number;
  deletions: number;
  originalIndex: number;
}

interface TreeNodeFolder {
  type: "folder";
  name: string;
  path: string;
  children: (TreeNodeFolder | TreeNodeFile)[];
}

interface TreeNodeFile {
  type: "file";
  name: string;
  file: TreeFileItem;
}

type TreeNode = TreeNodeFolder | TreeNodeFile;

function buildFileTree(files: TreeFileItem[]): TreeNodeFolder {
  const root: TreeNodeFolder = {
    type: "folder",
    name: "root",
    path: "",
    children: [],
  };

  for (const file of files) {
    const rawPath = file.newPath || file.path;
    const parts = rawPath.split("/").filter(Boolean);
    let currentFolder = root;

    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      let subFolder = currentFolder.children.find(
        (c): c is TreeNodeFolder => c.type === "folder" && c.name === part
      );
      if (!subFolder) {
        subFolder = {
          type: "folder",
          name: part,
          path: `${currentFolder.path ? currentFolder.path + "/" : ""}${part}`,
          children: [],
        };
        currentFolder.children.push(subFolder);
      }
      currentFolder = subFolder;
    }

    const fileName = parts[parts.length - 1] || rawPath;
    currentFolder.children.push({
      type: "file",
      name: fileName,
      file,
    });
  }

  return root;
}

export interface TreeViewProps {
  files: TreeFileItem[];
  selectedIndex: number;
  onSelectFile: (index: number) => void;
  className?: string;
}

export const TreeView: React.FC<TreeViewProps> = ({
  files,
  selectedIndex,
  onSelectFile,
  className = "",
}) => {
  const treeRoot = useMemo(() => buildFileTree(files), [files]);
  const [collapsedFolders, setCollapsedFolders] = useState<Set<string>>(new Set());

  const toggleFolder = (folderPath: string) => {
    setCollapsedFolders((prev) => {
      const next = new Set(prev);
      if (next.has(folderPath)) {
        next.delete(folderPath);
      } else {
        next.add(folderPath);
      }
      return next;
    });
  };

  const renderNode = (node: TreeNode, depth: number = 0): React.ReactNode => {
    if (node.type === "folder") {
      const isCollapsed = collapsedFolders.has(node.path);
      return (
        <div key={`folder-${node.path || node.name}`} className="space-y-0.5">
          {node.path && (
            <button
              type="button"
              onClick={() => toggleFolder(node.path)}
              style={{ paddingLeft: `${depth * 14 + 8}px` }}
              className="w-full flex items-center gap-1.5 py-1 text-left text-xs font-mono text-[#8C887E] hover:text-[#EDEBE6] hover:bg-[#1E201B] rounded-md transition-colors"
            >
              {isCollapsed ? (
                <ChevronRight className="w-3.5 h-3.5 shrink-0 text-[#6E6B63]" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 shrink-0 text-[#6E6B63]" />
              )}
              {isCollapsed ? (
                <Folder className="w-3.5 h-3.5 shrink-0 text-[#D2F832]/70" />
              ) : (
                <FolderOpen className="w-3.5 h-3.5 shrink-0 text-[#D2F832]" />
              )}
              <span className="truncate">{node.name}</span>
            </button>
          )}
          {!isCollapsed && (
            <div>
              {node.children.map((child) => renderNode(child, node.path ? depth + 1 : depth))}
            </div>
          )}
        </div>
      );
    }

    const { file, name } = node;
    const isSelected = file.originalIndex === selectedIndex;

    const statusBadge =
      file.status === "NEW"
        ? { text: "+", color: "text-emerald-400 border-emerald-500/40 bg-emerald-500/10" }
        : file.status === "DELETED"
        ? { text: "-", color: "text-rose-400 border-rose-500/40 bg-rose-500/10" }
        : file.status === "RENAMED"
        ? { text: "R", color: "text-blue-400 border-blue-500/40 bg-blue-500/10" }
        : { text: "M", color: "text-[#D2F832] border-[#D2F832]/40 bg-[#D2F832]/10" };

    return (
      <button
        key={`file-${file.originalIndex}-${file.path}`}
        type="button"
        onClick={() => onSelectFile(file.originalIndex)}
        style={{ paddingLeft: `${depth * 14 + 10}px` }}
        className={`w-full flex items-center justify-between py-1.5 pr-2.5 text-left text-xs font-mono transition-colors rounded-md group select-none ${
          isSelected
            ? "bg-[#252820] text-white font-semibold border-l-2 border-[#D2F832]"
            : "text-[#EDEBE6]/80 hover:bg-[#1E201B] hover:text-white"
        }`}
        title={file.path}
      >
        <div className="flex items-center gap-1.5 min-w-0 pr-2">
          <span
            className={`w-4 h-4 rounded text-[10px] flex items-center justify-center font-bold border shrink-0 ${statusBadge.color}`}
          >
            {statusBadge.text}
          </span>
          <span className="truncate">{name}</span>
          <span className="sr-only">{file.path}</span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0 text-[10px]">
          {file.isBinary ? (
            <span className="text-[#8C887E]">bin</span>
          ) : (
            <>
              {file.additions > 0 && <span className="text-emerald-400 font-mono">+{file.additions}L</span>}
              {file.deletions > 0 && <span className="text-rose-400 font-mono">-{file.deletions}L</span>}
            </>
          )}
        </div>
      </button>
    );
  };

  return (
    <div className={`overflow-y-auto select-none p-1.5 ${className}`}>
      {renderNode(treeRoot, 0)}
    </div>
  );
};
