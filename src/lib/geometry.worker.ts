import { computeParametricMetrics, renderDraftingCanvas } from "./parametric";
import type { ParametricParams } from "../types";

type WorkerInbound =
  | { kind: "init"; canvas: OffscreenCanvas; width: number; height: number }
  | { kind: "render"; params: ParametricParams; dark: boolean };

let offscreen: OffscreenCanvas | null = null;
let offscreenCtx: OffscreenCanvasRenderingContext2D | null = null;
let surfaceWidth = 560;
let surfaceHeight = 400;

self.addEventListener("message", (event: MessageEvent<WorkerInbound>) => {
  if (event.origin && event.origin !== self.location.origin) return;
  const msg = event.data;
  if (msg.kind === "init") {
    offscreen = msg.canvas;
    surfaceWidth = msg.width;
    surfaceHeight = msg.height;
    offscreenCtx = offscreen.getContext("2d");
    return;
  }
  if (msg.kind === "render" && offscreenCtx) {
    const metrics = computeParametricMetrics(msg.params);
    renderDraftingCanvas(offscreenCtx, surfaceWidth, surfaceHeight, msg.params, metrics, msg.dark);
  }
});
