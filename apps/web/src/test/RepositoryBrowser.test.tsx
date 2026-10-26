import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { githubApi, type Content, type RepoLink } from "../api/githubClient";
import { RepositoryBrowser } from "../components/RepositoryBrowser";
import { GitHubConnectionPanel } from "../components/GitHubConnectionPanel";

const account = vi.hoisted(() => ({ role: "owner" }));
vi.mock("../context/AuthContext", () => ({
  useAuth: () => ({ workspace: { id: "workspace-1", role: account.role } }),
}));
const sha = "a".repeat(40);
const link: RepoLink = {
  installation_id: 55,
  repository_id: 123,
  full_name: "team/hackathon",
  default_branch: "main",
};
const root: Content = {
  path: "",
  commit_sha: sha,
  type: "dir",
  directory_limit_reached: false,
  entries: [{ name: "src", path: "src", type: "dir", size: 0 }],
};
function open() {
  return render(
    <MemoryRouter>
      <RepositoryBrowser projectId="project-1" />
    </MemoryRouter>,
  );
}

describe("Real repository browser", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    account.role = "owner";
    vi.spyOn(githubApi, "status").mockResolvedValue({
      configured: true,
      connected: true,
      login: "octocat",
      install_url: "https://github.com/apps/daftar/installations/new",
    });
    vi.spyOn(githubApi, "repository").mockResolvedValue({ repository: link });
    vi.spyOn(githubApi, "branches").mockResolvedValue({
      items: [
        { name: "main", sha, protected: true },
        { name: "feature", sha: "b".repeat(40), protected: false },
      ],
    });
    vi.spyOn(githubApi, "content").mockResolvedValue(root);
  });
  it("shows an empty repository without inventing files or requesting a nonexistent branch", async () => {
    vi.mocked(githubApi.branches).mockResolvedValue({ items: [] });
    open();
    expect(await screen.findByText("No commits yet.")).toBeVisible();
    expect(githubApi.content).not.toHaveBeenCalled();
  });
  it("pins folder navigation to the viewed commit and escapes source code", async () => {
    vi.mocked(githubApi.content).mockImplementation(
      async (_project, _branch, path) =>
        path
          ? {
              path,
              commit_sha: sha,
              type: "file",
              directory_limit_reached: false,
              text: "<script>window.stolen=true</script>",
            }
          : root,
    );
    const { container } = open();
    fireEvent.click(await screen.findByRole("button", { name: "src" }));
    expect(await screen.findByLabelText("src")).toHaveTextContent(
      "<script>window.stolen=true</script>",
    );
    expect(container.querySelector("script")).toBeNull();
    expect(githubApi.content).toHaveBeenLastCalledWith(
      "project-1",
      "main",
      "src",
      sha,
    );
    fireEvent.click(screen.getByRole("combobox", { name: "Branch" }));
    fireEvent.click(screen.getByRole("option", { name: "feature" }));
    await waitFor(() =>
      expect(githubApi.content).toHaveBeenLastCalledWith(
        "project-1",
        "feature",
        "",
        undefined,
      ),
    );
  });
  it("shows a GitHub permission failure and removes the old file content", async () => {
    vi.mocked(githubApi.content)
      .mockResolvedValueOnce({ ...root, type: "file", text: "private source" })
      .mockRejectedValueOnce(new Error("Repository access was revoked"));
    open();
    expect(await screen.findByText("private source")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Refresh repository" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Repository access was revoked",
    );
    expect(screen.queryByText("private source")).not.toBeInTheDocument();
  });
  it("lets only the owner select an installed repository", async () => {
    vi.mocked(githubApi.repository).mockResolvedValue({ repository: null });
    vi.spyOn(githubApi, "installations").mockResolvedValue({
      items: [{ id: 55, account: "octocat" }],
    });
    vi.spyOn(githubApi, "repositories").mockResolvedValue({
      items: [
        {
          id: 123,
          full_name: link.full_name,
          default_branch: "main",
          private: true,
        },
      ],
    });
    const bind = vi.spyOn(githubApi, "bind").mockImplementation(async () => {
      vi.mocked(githubApi.repository).mockResolvedValue({ repository: link });
      return link;
    });
    open();
    fireEvent.click(
      await screen.findByRole("button", { name: "Choose repository" }),
    );
    fireEvent.click(
      await screen.findByRole("combobox", { name: "GitHub account" }),
    );
    fireEvent.click(screen.getByRole("option", { name: "octocat" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "team/hackathon" }),
    );
    expect(bind).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", { name: "Share repository" }),
    ).toHaveTextContent("Everyone in this workspace");
    fireEvent.click(
      screen.getByRole("button", { name: "Share with workspace" }),
    );
    expect(await screen.findByRole("button", { name: "src" })).toBeVisible();
    expect(bind).toHaveBeenCalledWith(
      "project-1",
      55,
      expect.objectContaining({ id: 123, full_name: link.full_name }),
    );
  });
  it("does not offer owner controls to a member", async () => {
    account.role = "member";
    open();
    await screen.findByRole("button", { name: "src" });
    expect(
      screen.queryByRole("button", { name: "Unlink repository" }),
    ).not.toBeInTheDocument();
  });
  it("does not offer repository selection before GitHub is configured and connected", async () => {
    vi.mocked(githubApi.repository).mockResolvedValue({ repository: null });
    vi.mocked(githubApi.status).mockResolvedValue({
      configured: false,
      connected: false,
    });
    open();
    expect(
      await screen.findByText("Repository access needs administrator setup."),
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "Choose repository" }),
    ).not.toBeInTheDocument();
  });
  it("ignores a folder response arriving after navigation has changed", async () => {
    let finish: ((value: Content) => void) | undefined;
    vi.mocked(githubApi.content)
      .mockResolvedValueOnce(root)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue(root);
    open();
    fireEvent.click(await screen.findByRole("button", { name: "src" }));
    fireEvent.click(screen.getByRole("button", { name: "Files" }));
    await screen.findByRole("button", { name: "src" });
    await act(async () => {
      finish?.({
        path: "src",
        commit_sha: sha,
        type: "file",
        directory_limit_reached: false,
        text: "stale folder result",
      });
    });
    expect(screen.queryByText("stale folder result")).not.toBeInTheDocument();
  });
  it("requires a deliberate disconnect and refreshes connection state afterward", async () => {
    const disconnect = vi.spyOn(githubApi, "disconnect").mockResolvedValue();
    const changed = vi.fn();
    render(
      <MemoryRouter>
        <GitHubConnectionPanel onConnected={changed} />
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    expect(disconnect).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Disconnect GitHub" }));
    await waitFor(() => expect(disconnect).toHaveBeenCalledWith("workspace-1"));
    expect(changed).toHaveBeenCalledTimes(1);
  });
});
