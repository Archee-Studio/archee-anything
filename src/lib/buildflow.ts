import type { AnythingRepositoryCard, AnythingRepositoryView } from "./commons-api";
import type { CatalogPart } from "../types";

export type BuildFlowStatus = "passing" | "not_configured";

export interface BuildFlowArtifact {
  kind: "3d" | "2d" | "bom" | "step" | "dxf";
  label: string;
  available: boolean;
}

export interface BuildFlowState {
  status: BuildFlowStatus;
  workflowPath: string;
  compiler: string;
  summary: string;
  artifacts: BuildFlowArtifact[];
  snippet: string;
}

export function buildWorkflowSnippet(owner: string, slug: string): string {
  return `# .archee/workflows/build.md
name: build-drawing
repo: "@${owner}/${slug}"
on: [push, pull_request]
steps:
  - arc verify --strict
  - arc render --2d --3d --out dist/
  - arc export --dxf --step --bom`;
}

export function resolveBuildFlow(
  owner: string,
  slug: string,
  part: CatalogPart,
  card: AnythingRepositoryCard | null,
  detail: AnythingRepositoryView | null,
): BuildFlowState {
  const snippet = buildWorkflowSnippet(owner, slug);
  const tier =
    detail?.verification_tier ?? card?.verification_tier ?? (part.sealId ? "built" : "arc");
  const format = (detail?.source_format ?? card?.source_format ?? "arc").toLowerCase();
  const hasVerifySummary =
    detail?.verify_summary !== null &&
    detail?.verify_summary !== undefined &&
    typeof detail.verify_summary === "object" &&
    Object.keys(detail.verify_summary).length > 0;
  const hasRegisteredFlow =
    tier === "built" || tier === "arc" || format === "arc" || hasVerifySummary;

  if (!hasRegisteredFlow) {
    return {
      status: "not_configured",
      workflowPath: ".archee/workflows/build.md",
      compiler: "arcl",
      summary:
        "This repository has not registered a build flow yet. Add a workflow file to auto-render 2D drawings, 3D previews, and BOMs from .arcl.",
      artifacts: [
        { kind: "2d", label: "2D Drawing", available: false },
        { kind: "3d", label: "3D Preview", available: false },
        { kind: "dxf", label: "DXF", available: false },
        { kind: "step", label: "STEP", available: false },
        { kind: "bom", label: "BOM", available: false },
      ],
      snippet,
    };
  }

  return {
    status: "passing",
    workflowPath: ".archee/workflows/build.md",
    compiler: "arcl -> drawing",
    summary:
      tier === "built"
        ? "Build flow verified and shop-proven. 2D drawing, 3D preview, DXF, STEP, and BOM are ready."
        : "Build flow active. .arcl source compiles cleanly to 2D drawing, 3D preview, and export pack.",
    artifacts: [
      { kind: "2d", label: "2D Drawing", available: true },
      { kind: "3d", label: "3D Preview", available: true },
      { kind: "dxf", label: "DXF", available: true },
      { kind: "step", label: "STEP", available: true },
      { kind: "bom", label: "BOM", available: true },
    ],
    snippet,
  };
}
