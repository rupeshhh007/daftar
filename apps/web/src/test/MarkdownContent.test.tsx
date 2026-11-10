import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { MarkdownContent } from "../components/MarkdownContent";

it("renders tables and code while keeping untrusted HTML and unsafe links inert", () => {
  render(<MarkdownContent content={'| Item | State |\n| --- | --- |\n| **Plan** | Ready |\n\n```js\nconst x = 1;\n```\n\n<img src=x onerror=alert(1)>\n\n[unsafe](javascript:alert)\n[docs](https://example.com/docs)'} />);
  expect(screen.getByRole("table")).toHaveTextContent("PlanReady");
  expect(screen.getByRole("link", { name: "docs" })).toHaveAttribute("href", "https://example.com/docs");
  expect(screen.queryByRole("link", { name: "unsafe" })).not.toBeInTheDocument();
  expect(document.querySelector('img[src="x"]')).toBeNull();
  expect(screen.getByText("const")).toBeVisible();
});
