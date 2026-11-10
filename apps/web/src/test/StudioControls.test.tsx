import { useState } from "react";
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { StudioSelect } from "../components/StudioSelect";
import { StudioDialog } from "../components/StudioDialog";
import { SearchField } from "../components/SearchField";

function SelectHarness({
  onChange = vi.fn(),
}: {
  onChange?: (value: string) => void;
}) {
  const [value, setValue] = useState("recent");
  return (
    <StudioSelect
      aria-label="Sort"
      value={value}
      onValueChange={(next) => {
        setValue(next);
        onChange(next);
      }}
    >
      <option value="recent">Recent first</option>
      <option value="disabled" disabled>
        Unavailable
      </option>
      <option value="name">Alphabetical</option>
      <option value="oldest">Oldest first</option>
    </StudioSelect>
  );
}

describe("Studio select", () => {
  it("browses without committing, skips disabled options, and commits with Enter", () => {
    const change = vi.fn();
    render(<SelectHarness onChange={change} />);
    const trigger = screen.getByRole("combobox", { name: "Sort" });
    trigger.focus();
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    fireEvent.keyDown(trigger, { key: "ArrowDown" });
    expect(change).not.toHaveBeenCalled();
    expect(trigger).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Alphabetical" }).id,
    );
    fireEvent.keyDown(trigger, { key: "Enter" });
    expect(change).toHaveBeenCalledWith("name");
    expect(trigger).toHaveTextContent("Alphabetical");
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("cancels with Escape or outside pointer, supports typeahead and Home/End", () => {
    const change = vi.fn();
    render(<SelectHarness onChange={change} />);
    const trigger = screen.getByRole("combobox");
    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: "End" });
    expect(trigger).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Oldest first" }).id,
    );
    fireEvent.keyDown(trigger, { key: "Home" });
    expect(trigger).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Recent first" }).id,
    );
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(change).not.toHaveBeenCalled();
    expect(trigger).toHaveTextContent("Recent first");
    fireEvent.keyDown(trigger, { key: "a" });
    expect(trigger).toHaveAttribute(
      "aria-activedescendant",
      screen.getByRole("option", { name: "Alphabetical" }).id,
    );
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("renders options inside a modal dialog and ignores disabled choices", () => {
    const change = vi.fn();
    render(
      <dialog open>
        <SelectHarness onChange={change} />
      </dialog>,
    );
    fireEvent.click(screen.getByRole("combobox"));
    const list = screen.getByRole("listbox");
    expect(list.closest("dialog")).toBe(screen.getByRole("dialog"));
    fireEvent.click(screen.getByRole("option", { name: "Unavailable" }));
    expect(change).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("option", { name: "Alphabetical" }));
    expect(change).toHaveBeenCalledWith("name");
  });

  it("closes on Tab and never opens a disabled select", () => {
    const { rerender } = render(<SelectHarness />);
    const trigger = screen.getByRole("combobox");
    fireEvent.click(trigger);
    fireEvent.keyDown(trigger, { key: "Tab" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    rerender(
      <StudioSelect
        aria-label="Disabled"
        value=""
        onValueChange={vi.fn()}
        disabled
      >
        <option value="">Empty</option>
      </StudioSelect>,
    );
    fireEvent.click(screen.getByRole("combobox"));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });
});

it("clears search with Escape or its button and retains input focus", () => {
  function Harness() {
    const [value, setValue] = useState("JanSetu");
    return (
      <SearchField label="Search projects" value={value} onChange={setValue} />
    );
  }
  render(<Harness />);
  const input = screen.getByRole("searchbox");
  fireEvent.click(
    screen.getByRole("button", { name: "Clear search projects" }),
  );
  expect(input).toHaveValue("");
  expect(input).toHaveFocus();
  fireEvent.change(input, { target: { value: "CrisisOS" } });
  fireEvent.keyDown(input, { key: "Escape" });
  expect(input).toHaveValue("");
  expect(screen.queryByRole("button")).not.toBeInTheDocument();
});

describe("Studio dialog", () => {
  it("focuses a field and restores focus after dismissal", () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button onClick={() => setOpen(true)}>Open</button>
          {open && (
            <StudioDialog label="Repository" onClose={() => setOpen(false)}>
              <div>
                <input aria-label="Path" />
              </div>
            </StudioDialog>
          )}
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByRole("button", { name: "Open" });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole("textbox", { name: "Path" })).toHaveFocus();
    fireEvent(
      screen.getByRole("dialog", { name: "Repository" }),
      new Event("cancel", { bubbles: false, cancelable: true }),
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(opener).toHaveFocus();
  });

  it("keeps a submitting dialog open when Escape is pressed", () => {
    const close = vi.fn();
    render(
      <StudioDialog label="Saving" busy onClose={close}>
        <div>
          <button>Save</button>
        </div>
      </StudioDialog>,
    );
    fireEvent(
      screen.getByRole("dialog"),
      new Event("cancel", { bubbles: false, cancelable: true }),
    );
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toHaveAttribute("aria-busy", "true");
  });
});
