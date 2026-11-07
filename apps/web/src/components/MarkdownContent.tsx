import React, { useState } from "react";
import { Check, Copy, Terminal } from "lucide-react";

interface MarkdownContentProps {
  content: string;
  className?: string;
  theme?: "dark" | "paper";
}

interface CodeBlockProps {
  language: string;
  code: string;
}

const CodeBlock: React.FC<CodeBlockProps> = ({ language, code }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback
    }
  };

  const lines = code.trimEnd().split("\n");

  return (
    <div className="my-4 rounded-lg overflow-hidden border border-studio-line bg-studio-paper text-xs font-mono shadow-md">
      {/* Code Header Bar */}
      <div className="flex items-center justify-between px-3.5 py-2 bg-studio-paper border-b border-studio-line select-none">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-studio-muted" />
          <span className="text-[11px] font-bold uppercase tracking-wider text-studio-ink/80">
            {language || "code"}
          </span>
        </div>
        <button
          type="button"
          onClick={handleCopy}
          className="flex items-center gap-1.5 px-2 py-1 rounded bg-studio-paper hover:bg-studio-paper text-studio-muted hover:text-studio-ink transition-colors text-[11px]"
          title="Copy code to clipboard"
        >
          {copied ? (
            <>
              <Check className="w-3 h-3 text-studio-blue" />
              <span className="text-studio-blue">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>

      {/* Code Body with Line Numbers */}
      <div className="overflow-x-auto p-3.5 leading-relaxed">
        <table role="presentation" className="w-full border-collapse">
          <tbody>
            {lines.map((line, idx) => (
              <tr key={idx} className="hover:bg-studio-paper/50">
                <td className="w-8 pr-4 text-right text-studio-muted select-none text-[11px] align-top">
                  {idx + 1}
                </td>
                <td className="text-studio-ink font-mono whitespace-pre text-[12px] align-top">
                  {highlightSyntax(line, language)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

// Lightweight, resilient syntax highlighting for common code tokens
function highlightSyntax(line: string, _language: string): React.ReactNode {
  // Comments
  if (line.trim().startsWith("//") || line.trim().startsWith("#") || line.trim().startsWith("--")) {
    return <span className="text-studio-muted italic">{line}</span>;
  }

  // Common keywords regex
  const keywords =
    /\b(const|let|var|function|return|import|export|from|async|await|def|class|if|else|for|while|try|catch|except|SELECT|FROM|WHERE|JOIN|CREATE|TABLE|INDEX|PRIMARY|KEY|TEXT|INT|NOT|NULL|DEFAULT|NOW)\b/g;

  // Split line by tokens
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;

  // Simple string matcher
  const stringRegex = /(["'`])(?:(?=(\\?))\2.)*?\1/g;
  let match: RegExpExecArray | null;

  // If line has strings or keywords, tokenize
  const tokens: { start: number; end: number; type: "string" | "keyword"; text: string }[] = [];

  while ((match = stringRegex.exec(line)) !== null) {
    tokens.push({ start: match.index, end: match.index + match[0].length, type: "string", text: match[0] });
  }

  while ((match = keywords.exec(line)) !== null) {
    // Check if overlap with string
    const overlap = tokens.some((t) => match!.index >= t.start && match!.index < t.end);
    if (!overlap) {
      tokens.push({ start: match.index, end: match.index + match[0].length, type: "keyword", text: match[0] });
    }
  }

  tokens.sort((a, b) => a.start - b.start);

  tokens.forEach((token, i) => {
    if (token.start > lastIndex) {
      parts.push(line.substring(lastIndex, token.start));
    }
    if (token.type === "keyword") {
      parts.push(
        <span key={i} className="text-[#e06d53] font-bold">
          {token.text}
        </span>
      );
    } else {
      parts.push(
        <span key={i} className="text-studio-ink">
          {token.text}
        </span>
      );
    }
    lastIndex = token.end;
  });

  if (lastIndex < line.length) {
    parts.push(line.substring(lastIndex));
  }

  return parts.length > 0 ? parts : line;
}

export const MarkdownContent: React.FC<MarkdownContentProps> = ({
  content,
  className = "",
  theme = "paper",
}) => {
  if (!content) return null;

  // Parse markdown content into blocks
  const blocks: React.ReactNode[] = [];
  const lines = content.split("\n");
  let i = 0;

  const isPaper = theme === "paper";

  while (i < lines.length) {
    const line = lines[i];

    const tableCells = (value: string) => value.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(cell => cell.trim());
    if (line.includes("|") && lines[i + 1]?.includes("|")) {
      const headers = tableCells(line);
      const separators = tableCells(lines[i + 1]);
      if (headers.length > 1 && separators.length === headers.length && separators.every(cell => /^:?-{3,}:?$/.test(cell))) {
        i += 2;
        const rows: string[][] = [];
        while (i < lines.length && lines[i].includes("|") && tableCells(lines[i]).length === headers.length) rows.push(tableCells(lines[i++]));
        blocks.push(<div key={`table-${i}`} className="my-4 overflow-x-auto" tabIndex={0} aria-label="Scrollable table"><table className="w-full text-sm border-collapse"><thead><tr>{headers.map((cell, index) => <th key={index} className="border-b border-studio-line px-3 py-2 text-left">{renderInline(cell, theme)}</th>)}</tr></thead><tbody>{rows.map((row, index) => <tr key={index}>{row.map((cell, column) => <td key={column} className="border-b border-studio-line px-3 py-2">{renderInline(cell, theme)}</td>)}</tr>)}</tbody></table></div>);
        continue;
      }
    }

    // Fenced Code Block ```language
    if (line.trim().startsWith("```")) {
      const language = line.trim().replace(/^```/, "").trim();
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) {
        codeLines.push(lines[i]);
        i++;
      }
      i++; // skip closing ```
      blocks.push(
        <CodeBlock
          key={`code-${i}`}
          language={language || "text"}
          code={codeLines.join("\n")}
        />
      );
      continue;
    }

    // Headings
    if (line.startsWith("# ")) {
      blocks.push(
        <h1
          key={`h1-${i}`}
          className={`text-xl sm:text-2xl font-bold font-sans tracking-tight mt-6 mb-3 first:mt-0 ${
            isPaper ? "text-studio-ink" : "text-studio-ink"
          }`}
        >
          {renderInline(line.replace(/^# /, ""), theme)}
        </h1>
      );
      i++;
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push(
        <h2
          key={`h2-${i}`}
          className={`text-lg sm:text-xl font-bold font-sans tracking-tight mt-5 mb-2.5 ${
            isPaper ? "text-studio-ink" : "text-studio-ink"
          }`}
        >
          {renderInline(line.replace(/^## /, ""), theme)}
        </h2>
      );
      i++;
      continue;
    }
    if (line.startsWith("### ")) {
      blocks.push(
        <h3
          key={`h3-${i}`}
          className={`text-base font-bold font-sans mt-4 mb-2 ${
            isPaper ? "text-studio-ink" : "text-studio-ink"
          }`}
        >
          {renderInline(line.replace(/^### /, ""), theme)}
        </h3>
      );
      i++;
      continue;
    }

    // Blockquote
    if (line.startsWith("> ")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].startsWith("> ")) {
        quoteLines.push(lines[i].replace(/^> /, ""));
        i++;
      }
      blocks.push(
        <blockquote
          key={`quote-${i}`}
          className={`border-l-2 border-studio-blue pl-3.5 py-1 my-3 text-sm italic rounded-r ${
            isPaper
              ? "text-studio-muted bg-studio-surface/60"
              : "text-studio-muted bg-studio-paper/30"
          }`}
        >
          {quoteLines.map((ql, qidx) => (
            <p key={qidx}>{renderInline(ql, theme)}</p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered List (- or *)
    if (/^[\*\-]\s+/.test(line)) {
      const listItems: string[] = [];
      while (i < lines.length && /^[\*\-]\s+/.test(lines[i])) {
        listItems.push(lines[i].replace(/^[\*\-]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul
          key={`ul-${i}`}
          className={`list-disc list-inside space-y-1 my-2.5 text-sm pl-1 ${
            isPaper ? "text-studio-ink" : "text-studio-ink/90"
          }`}
        >
          {listItems.map((item, idx) => (
            <li key={idx} className="leading-relaxed">
              {renderInline(item, theme)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered List
    if (/^\d+\.\s+/.test(line)) {
      const listItems: { num: string; text: string }[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        const match = lines[i].match(/^(\d+)\.\s+(.*)$/);
        if (match) {
          listItems.push({ num: match[1], text: match[2] });
        }
        i++;
      }
      blocks.push(
        <ol
          key={`ol-${i}`}
          className={`space-y-1.5 my-3 text-sm ${
            isPaper ? "text-studio-ink" : "text-studio-ink/90"
          }`}
        >
          {listItems.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 leading-relaxed">
              <span
                className={`font-mono text-xs mt-0.5 select-none ${
                  isPaper ? "text-studio-muted" : "text-studio-muted"
                }`}
              >
                {item.num}.
              </span>
              <span>{renderInline(item.text, theme)}</span>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Empty lines
    if (!line.trim()) {
      i++;
      continue;
    }

    // Regular Paragraph
    blocks.push(
      <p
        key={`p-${i}`}
        className={`text-sm sm:text-[15px] leading-relaxed my-2.5 font-sans ${
          isPaper ? "text-studio-ink" : "text-studio-ink/90"
        }`}
      >
        {renderInline(line, theme)}
      </p>
    );
    i++;
  }

  return <div className={`markdown-body space-y-1 ${className}`}>{blocks}</div>;
};

// Helper to render inline markdown: bold, italic, inline code, and links
function renderInline(text: string, theme: "dark" | "paper" = "paper"): React.ReactNode {
  const isPaper = theme === "paper";
  // Pattern matches `inline code`, **bold**, *italic*, and [link](url)
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(text.substring(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("`") && token.endsWith("`")) {
      parts.push(
        <code
          key={match.index}
          className={`px-1.5 py-0.5 rounded font-mono text-[12px] border ${
            isPaper
              ? "bg-studio-surface border-studio-line text-studio-ink"
              : "bg-studio-paper border-studio-line text-studio-blue"
          }`}
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("**") && token.endsWith("**")) {
      parts.push(
        <strong
          key={match.index}
          className={`font-bold ${isPaper ? "text-studio-ink" : "text-studio-ink"}`}
        >
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      parts.push(
        <em
          key={match.index}
          className={`italic ${isPaper ? "text-studio-ink/90" : "text-studio-ink/90"}`}
        >
          {token.slice(1, -1)}
        </em>
      );
    } else if (token.startsWith("[") && token.includes("](")) {
      const linkMatch = token.match(/\[([^\]]+)\]\(([^)]+)\)/);
      if (linkMatch && /^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(linkMatch[2].trim()) && !/[\u0000-\u001f\u007f]/.test(linkMatch[2])) {
        parts.push(
          <a
            key={match.index}
            href={linkMatch[2]}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 ${
              isPaper
                ? "text-blue-700 hover:text-blue-900 font-medium"
                : "text-studio-blue hover:text-studio-blue"
            }`}
          >
            {linkMatch[1]}
          </a>
        );
      } else parts.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    parts.push(text.substring(lastIndex));
  }

  return parts.length > 0 ? parts : text;
}
