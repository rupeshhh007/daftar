import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PublicationPanel } from "../components/PublicationPanel";
import { publicationApi, type PublicationStatus } from "../api/publicationClient";

const fixture: PublicationStatus = {
  writable: true, reason: null, latest: null,
  preview: { repository: "fixture/repo", base_commit: "a".repeat(40), base_branch: "main", branch: "daftar/mission-fixture", title: "Draft fixture", body: "Explicit component fixture; no real publication.", patch_digest: "b".repeat(64), approval_digest: "c".repeat(64), verification_id: "verification-fixture" },
};

describe("Draft PR review", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(publicationApi, "status").mockResolvedValue(fixture);
    vi.spyOn(publicationApi, "approve").mockResolvedValue({});
  });
  it("explains why the review button is unavailable while the draft loads", async () => {
    let finish!: (status: PublicationStatus) => void;
    vi.mocked(publicationApi.status).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(<PublicationPanel buildId="build-fixture" owner />);
    const review = screen.getByRole("button", { name: "Review publication" });
    expect(review).toBeDisabled();
    expect(review).toHaveAccessibleDescription("Checking GitHub publication availability…");
    finish(fixture);
    await waitFor(() => expect(review).toBeEnabled());
    expect(publicationApi.approve).not.toHaveBeenCalled();
  });
  it("does not publish on navigation and binds owner approval to the shown artifact and text", async () => {
    render(<PublicationPanel buildId="build-fixture" owner />);
    fireEvent.click(await screen.findByRole("button", { name: "Review publication" }));
    expect(publicationApi.approve).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toHaveTextContent("fixture/repo");
    expect(screen.getByRole("dialog")).toHaveTextContent("existing CI and preview deployments");
    expect(screen.getByRole("button", { name: "Create draft PR" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Approve this patch for a GitHub draft PR" }));
    fireEvent.click(screen.getByRole("button", { name: "Create draft PR" }));
    await waitFor(() => expect(publicationApi.approve).toHaveBeenCalledWith("build-fixture", "b".repeat(64), "verification-fixture", "c".repeat(64), false));
  });
  it("keeps a real permissions blocker visible without accepting a publication", async () => {
    vi.mocked(publicationApi.status).mockResolvedValue({ ...fixture, writable: false, reason: "GitHub App needs write access" });
    render(<PublicationPanel buildId="build-fixture" owner />);
    fireEvent.click(await screen.findByRole("button", { name: "Review publication" }));
    fireEvent.click(screen.getByRole("checkbox"));
    expect(screen.getByRole("button", { name: "Create draft PR" })).toBeDisabled();
    expect(publicationApi.approve).not.toHaveBeenCalled();
  });
  it("lets members open a retained PR without publication controls", async () => {
    vi.mocked(publicationApi.status).mockResolvedValue({ ...fixture, latest: { id: "pub-fixture", build_id: "build-fixture", state: "PUBLISHED", phase: "Draft PR created", branch: "daftar/mission-fixture", title: "Draft fixture", body: "Fixture", patch_digest: "b".repeat(64), approval_digest: "c".repeat(64), pr_url: "https://github.com/fixture/repo/pull/1" } });
    render(<PublicationPanel buildId="build-fixture" owner={false} />);
    expect(await screen.findByRole("link", { name: "Open PR" })).toHaveAttribute("href", "https://github.com/fixture/repo/pull/1");
    expect(screen.queryByRole("button", { name: "Review publication" })).not.toBeInTheDocument();
  });
});
