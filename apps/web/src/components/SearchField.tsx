import { useRef } from "react";
import { Search, X } from "lucide-react";

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
  id?: string;
  className?: string;
}

export function SearchField({
  value,
  onChange,
  label,
  id,
  className = "",
}: SearchFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className={`studio-search ${className}`}>
      <Search size={18} aria-hidden="true" />
      <input
        ref={input}
        id={id}
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        aria-label={label}
        placeholder={label}
        onKeyDown={(event) => {
          if (event.key === "Escape" && value) {
            event.preventDefault();
            event.stopPropagation();
            onChange("");
          }
        }}
      />
      {value && (
        <button
          type="button"
          className="search-clear"
          aria-label={`Clear ${label.toLowerCase()}`}
          onClick={() => {
            onChange("");
            input.current?.focus();
          }}
        >
          <X size={14} />
        </button>
      )}
    </div>
  );
}
