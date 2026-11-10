import React from "react";
import { act, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { OfficeCanvas } from "../../../../packages/office-scene/src/components/OfficeCanvas";

const scenes = vi.hoisted(
  () =>
    [] as Array<{
      canvas: HTMLCanvasElement;
      destroy: ReturnType<typeof vi.fn>;
      resize: ReturnType<typeof vi.fn>;
      updateAgents: ReturnType<typeof vi.fn>;
    }>,
);

vi.mock("../../../../packages/office-scene/src/OfficeScene", () => ({
  OfficeScene: class {
    canvas: HTMLCanvasElement;
    destroy = vi.fn();
    resize = vi.fn();
    updateAgents = vi.fn();
    setReducedMotion = vi.fn();
    constructor({ canvas }: { canvas: HTMLCanvasElement }) {
      this.canvas = canvas;
      scenes.push(this);
    }
    init() {
      return Promise.resolve();
    }
  },
}));

afterEach(() => {
  vi.restoreAllMocks();
  scenes.length = 0;
});

it("isolates canvases across StrictMode remounts and ignores late initialization", async () => {
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(
    {} as ReturnType<HTMLCanvasElement["getContext"]>,
  );
  const { container, unmount } = render(
    <React.StrictMode>
      <OfficeCanvas agents={{}} />
    </React.StrictMode>,
  );
  await act(async () => {
    await Promise.resolve();
  });
  expect(scenes).toHaveLength(2);
  expect(scenes[0].canvas).not.toBe(scenes[1].canvas);
  expect(scenes[0].canvas.isConnected).toBe(false);
  expect(scenes[0].destroy).toHaveBeenCalledTimes(1);
  expect(scenes[0].resize).not.toHaveBeenCalled();
  expect(scenes[1].canvas.isConnected).toBe(true);
  expect(container.querySelectorAll("canvas")).toHaveLength(1);
  expect(scenes[1].resize).toHaveBeenCalledTimes(1);
  unmount();
  expect(scenes[1].destroy).toHaveBeenCalledTimes(1);
});
