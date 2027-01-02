import { computeParametricMetrics, renderDraftingCanvas } from "./parametric";
import type { ParametricMetrics, ParametricParams } from "../types";

export interface GeometryViewport {
  readonly mode: "offscreen-worker" | "local-canvas2d";
  render(params: ParametricParams, dark: boolean): ParametricMetrics;
  dispose(): void;
}

export function createGeometryViewport(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
): GeometryViewport {
  if (typeof Worker !== "undefined" && typeof canvas.transferControlToOffscreen === "function") {
    let worker: Worker | null = null;
    let transferred = false;
    try {
      worker = new Worker(new URL("./geometry.worker.ts", import.meta.url), {
        type: "module",
      });
      const offscreen = canvas.transferControlToOffscreen();
      transferred = true;
      worker.postMessage({ kind: "init", canvas: offscreen, width, height }, [offscreen]);
      const activeWorker = worker;
      return {
        mode: "offscreen-worker",
        render(params: ParametricParams, dark: boolean): ParametricMetrics {
          const metrics = computeParametricMetrics(params);
          activeWorker.postMessage({ kind: "render", params, dark });
          return metrics;
        },
        dispose(): void {
          activeWorker.terminate();
        },
      };
    } catch {
      worker?.terminate();
      if (transferred) {
        return {
          mode: "local-canvas2d",
          render(params: ParametricParams): ParametricMetrics {
            return computeParametricMetrics(params);
          },
          dispose(): void {},
        };
      }
    }
  }

  const ctx = canvas.getContext("2d");
  return {
    mode: "local-canvas2d",
    render(params: ParametricParams, dark: boolean): ParametricMetrics {
      const metrics = computeParametricMetrics(params);
      if (ctx) {
        renderDraftingCanvas(ctx, width, height, params, metrics, dark);
      }
      return metrics;
    },
    dispose(): void {},
  };
}
