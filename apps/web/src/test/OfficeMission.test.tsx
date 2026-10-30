import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useOfficeMission } from "../components/useOfficeMission";

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  });
});
afterEach(() => vi.unstubAllGlobals());

it("follows live worker work and retains the mission after its worker finishes", () => {
  const select = vi.fn();
  window.localStorage.setItem("daftar_active_run_project", "old");
  const view = renderHook(({ live }) => useOfficeMission("project", null, live, select), {
    initialProps: { live: null as string | null },
  });
  expect(select).toHaveBeenLastCalledWith("old");
  view.rerender({ live: "new" });
  expect(select).toHaveBeenLastCalledWith("new");
  view.rerender({ live: null });
  expect(select).toHaveBeenLastCalledWith("new");
});

it("follows another window while preserving explicitly pinned mission links", () => {
  const select = vi.fn();
  const view = renderHook(({ pinned }) => useOfficeMission("project", pinned, null, select), {
    initialProps: { pinned: null as string | null },
  });
  act(() => window.dispatchEvent(new StorageEvent("storage", { key: "daftar_active_run_other", newValue: "unrelated" })));
  expect(select).not.toHaveBeenCalled();
  act(() => window.dispatchEvent(new StorageEvent("storage", { key: "daftar_active_run_project", newValue: "teammate" })));
  expect(select).toHaveBeenLastCalledWith("teammate");
  view.rerender({ pinned: "explicit" });
  act(() => window.dispatchEvent(new StorageEvent("storage", { key: "daftar_active_run_project", newValue: "later" })));
  expect(select).toHaveBeenLastCalledWith("explicit");
  view.unmount();
  select.mockClear();
  act(() => window.dispatchEvent(new StorageEvent("storage", { key: "daftar_active_run_project", newValue: "after-unmount" })));
  expect(select).not.toHaveBeenCalled();
});
