import { fireEvent, render } from "@testing-library/react";
import { expect, it } from "vitest";
import { StudioAccent } from "../components/StudioAccent";

it("keeps generated artwork decorative and removes failed assets without breaking the screen", () => {
  const view = render(<StudioAccent />);
  const image = view.container.querySelector("img")!;
  expect(image).toHaveAttribute("alt", "");
  expect(image).toHaveAttribute("aria-hidden", "true");
  fireEvent.error(image);
  expect(view.container.querySelector("img")).toBeNull();
});
