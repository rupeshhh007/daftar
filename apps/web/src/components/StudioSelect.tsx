import React, {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

interface StudioSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  children: React.ReactNode;
  "aria-label"?: string;
  id?: string;
  title?: string;
  className?: string;
  disabled?: boolean;
  required?: boolean;
  triggerRef?: React.RefObject<HTMLButtonElement>;
}

function optionText(node: React.ReactNode): string {
  return React.Children.toArray(node)
    .map((child) =>
      React.isValidElement<{ children?: React.ReactNode }>(child)
        ? optionText(child.props.children)
        : String(child),
    )
    .join("");
}

/** Focus stays on the combobox; arrows browse, Enter commits, Escape cancels. */
export function StudioSelect({
  value,
  onValueChange,
  children,
  id,
  title,
  className = "",
  disabled,
  required,
  triggerRef,
  "aria-label": label,
}: StudioSelectProps) {
  const uid = useId();
  const listId = `${uid}-options`;
  const internalRef = useRef<HTMLButtonElement>(null);
  const button = triggerRef ?? internalRef;
  const list = useRef<HTMLDivElement>(null);
  const typeahead = useRef({ text: "", time: 0 });
  const options = React.Children.toArray(children)
    .filter(React.isValidElement)
    .map((child) => {
      const props = (
        child as React.ReactElement<
          React.OptionHTMLAttributes<HTMLOptionElement>
        >
      ).props;
      return {
        value: String(props.value ?? ""),
        label: optionText(props.children),
        disabled: !!props.disabled,
      };
    });
  const selected = options.findIndex((option) => option.value === value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(selected);
  const [position, setPosition] = useState({
    left: 0,
    top: 0,
    width: 0,
    maxHeight: 280,
  });
  const [portal, setPortal] = useState<Element | null>(null);
  const show = () => {
    if (disabled) return;
    setActive(
      selected >= 0
        ? selected
        : options.findIndex((option) => !option.disabled),
    );
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open || !button.current) return;
    setPortal(button.current.closest("dialog") ?? document.body);
    const place = () => {
      const rect = button.current!.getBoundingClientRect();
      const desired = Math.min(280, options.length * 44 + 16);
      const below = window.innerHeight - rect.bottom - 16;
      const above = rect.top - 16;
      const flip = below < desired && above > below;
      const maxHeight = Math.max(80, Math.min(280, flip ? above : below));
      const width = Math.min(Math.max(rect.width, 210), window.innerWidth - 24);
      setPosition({
        left: Math.max(12, Math.min(rect.left, window.innerWidth - width - 12)),
        top: flip
          ? Math.max(12, rect.top - Math.min(desired, maxHeight) - 8)
          : rect.bottom + 8,
        width,
        maxHeight,
      });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open, options.length, button]);

  useEffect(() => {
    if (!open) return;
    const dismiss = (event: PointerEvent) => {
      if (
        !button.current?.contains(event.target as Node) &&
        !list.current?.contains(event.target as Node)
      )
        setOpen(false);
    };
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open, button]);
  useEffect(() => {
    if (!open) return;
    const menu = list.current;
    const option = document.getElementById(`${uid}-${active}`);
    if (!menu || !option) return;
    const top = option.offsetTop;
    if (top < menu.scrollTop) menu.scrollTop = top;
    else if (top + option.offsetHeight > menu.scrollTop + menu.clientHeight) {
      menu.scrollTop = top + option.offsetHeight - menu.clientHeight;
    }
  }, [active, open, uid]);
  useEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const commit = (index: number) => {
    if (!options[index] || options[index].disabled) return;
    onValueChange(options[index].value);
    setOpen(false);
    button.current?.focus();
  };
  const move = (direction: number) => {
    for (let n = 1; n <= options.length; n++) {
      const index = (active + n * direction + options.length) % options.length;
      if (!options[index].disabled) {
        setActive(index);
        break;
      }
    }
  };
  const keyDown = (event: React.KeyboardEvent) => {
    if (
      ["ArrowDown", "ArrowUp", "Home", "End", "Enter", " "].includes(event.key)
    ) {
      event.preventDefault();
      if (!open) {
        show();
        return;
      }
      if (event.key === "ArrowDown") move(1);
      if (event.key === "ArrowUp") move(-1);
      if (event.key === "Home")
        setActive(options.findIndex((option) => !option.disabled));
      if (event.key === "End")
        setActive(options.map((option) => !option.disabled).lastIndexOf(true));
      if (event.key === "Enter" || event.key === " ") commit(active);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
    } else if (event.key === "Tab") setOpen(false);
    else if (
      event.key.length === 1 &&
      !event.ctrlKey &&
      !event.metaKey &&
      !event.altKey
    ) {
      const now = Date.now();
      const text =
        (now - typeahead.current.time < 600 ? typeahead.current.text : "") +
        event.key.toLowerCase();
      typeahead.current = { text, time: now };
      const index = options.findIndex(
        (option) =>
          !option.disabled && option.label.toLowerCase().startsWith(text),
      );
      if (index >= 0) {
        if (!open) show();
        setActive(index);
      }
    }
  };

  return (
    <>
      <button
        ref={button}
        id={id}
        title={title}
        type="button"
        role="combobox"
        aria-label={label}
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-haspopup="listbox"
        aria-required={required || undefined}
        aria-activedescendant={
          open && active >= 0 ? `${uid}-${active}` : undefined
        }
        disabled={disabled}
        className={`studio-select ${className}`}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={keyDown}
        onBlur={(event) => {
          if (!list.current?.contains(event.relatedTarget as Node))
            setOpen(false);
        }}
      >
        <span>{options[selected]?.label ?? "Select…"}</span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      {open &&
        portal &&
        createPortal(
          <div
            ref={list}
            id={listId}
            role="listbox"
            aria-label={label}
            className="studio-select-menu"
            style={position}
            onPointerDown={(event) => event.preventDefault()}
          >
            {options.map((option, index) => (
              <div
                id={`${uid}-${index}`}
                key={option.value}
                role="option"
                aria-selected={option.value === value}
                aria-disabled={option.disabled || undefined}
                data-active={index === active}
                className="studio-select-option"
                onPointerMove={() => {
                  if (!option.disabled) setActive(index);
                }}
                onClick={() => commit(index)}
              >
                <span>{option.label}</span>
                {option.value === value && (
                  <Check size={15} aria-hidden="true" />
                )}
              </div>
            ))}
          </div>,
          portal,
        )}
    </>
  );
}
