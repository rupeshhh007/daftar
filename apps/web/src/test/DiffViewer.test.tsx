import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { DiffViewer, parseUnifiedDiff } from "../components/DiffViewer";

describe("DiffViewer Component", () => {
  const sampleDiff = `diff --git a/src/api/health.py b/src/api/health.py
new file mode 100644
index 0000000..8a91b2c
--- /dev/null
+++ b/src/api/health.py
@@ -0,0 +1,5 @@
+from fastapi import APIRouter
+
+router = APIRouter()
+
+@router.get("/health")
diff --git a/src/main.py b/src/main.py
index 1234567..89abcdef 100644
--- a/src/main.py
+++ b/src/main.py
@@ -10,3 +10,4 @@
 def create_app():
-    app = FastAPI()
+    app = FastAPI(title="Daftar")
+    app.include_router(health_router)
`;

  it("parses unified diff into files with additions, deletions, and statuses", () => {
    const files = parseUnifiedDiff(sampleDiff);
    expect(files).toHaveLength(2);

    expect(files[0].path).toBe("src/api/health.py");
    expect(files[0].status).toBe("NEW");
    expect(files[0].additions).toBe(5);
    expect(files[0].deletions).toBe(0);

    expect(files[1].path).toBe("src/main.py");
    expect(files[1].status).toBe("MODIFIED");
    expect(files[1].additions).toBe(2);
    expect(files[1].deletions).toBe(1);
  });

  it("renders diff viewer with active file path, line numbers, and changes", () => {
    render(<DiffViewer diffText={sampleDiff} diffStat="2 files changed, 7 insertions(+), 1 deletion(-)" />);

    expect(screen.getAllByText("src/api/health.py").length).toBeGreaterThan(0);
    expect(screen.getAllByText("NEW").length).toBeGreaterThan(0);
    expect(screen.getByText("+5")).toBeInTheDocument();

    // Verify content rendered
    expect(screen.getByText("from fastapi import APIRouter")).toBeInTheDocument();
    expect(screen.getByText('@router.get("/health")')).toBeInTheDocument();
  });

  it("renders clean empty state when diffText is null or empty", () => {
    render(<DiffViewer diffText={null} diffStat={null} />);
    expect(screen.getByText(/No modified files to inspect/i)).toBeInTheDocument();
  });
});
