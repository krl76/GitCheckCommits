/*
  html-to-image is ~292 kB (it bundles the whole DOM-to-SVG serializer) and is
  only needed when the user actually exports a PNG, so it is pulled in on
  demand instead of sitting in the entry chunk.
*/
import { chartTokens } from "./tokens";

type ToPng = typeof import("html-to-image")["toPng"];

let toPngPromise: Promise<ToPng> | null = null;

function loadToPng(): Promise<ToPng> {
  if (!toPngPromise) {
    toPngPromise = import("html-to-image").then((mod) => mod.toPng);
  }
  return toPngPromise;
}

const TRANSPARENT_PIXEL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

export function formatExportError(err: unknown): string {
  if (err instanceof Error) return err.message || String(err);
  if (typeof err === "string") return err;
  if (err && typeof err === "object" && "type" in err) {
    return `Failed to render image (${String((err as { type: unknown }).type)})`;
  }
  return String(err);
}

/**
 * Captures an HTML element to a PNG data URL with CORS-safe image fallback
 * and automatic 1x fallback if 2x rendering exceeds WebKit canvas limits.
 */
export async function captureElementToPng(element: HTMLElement): Promise<string> {
  const themeBg = getComputedStyle(element).getPropertyValue("--bg-canvas").trim();
  const backgroundColor = themeBg || chartTokens().bgCanvas;
  const baseOptions = {
    backgroundColor,
    skipFonts: true,
    imagePlaceholder: TRANSPARENT_PIXEL,
    onImageErrorHandler: () => true,
  };

  const maxDim = Math.max(element.clientWidth, element.clientHeight, 1);
  const preferredRatio = maxDim * 2 > 16000 ? 1 : 2;
  const toPng = await loadToPng();

  try {
    const dataUrl = await toPng(element, { ...baseOptions, pixelRatio: preferredRatio });
    if (dataUrl && dataUrl.startsWith("data:image/png") && dataUrl.length > 30) {
      return dataUrl;
    }
  } catch (err) {
    if (preferredRatio === 1) {
      throw new Error(formatExportError(err));
    }
  }

  try {
    const fallbackUrl = await toPng(element, { ...baseOptions, pixelRatio: 1 });
    if (!fallbackUrl || !fallbackUrl.startsWith("data:image/png") || fallbackUrl.length <= 30) {
      throw new Error("Rendered PNG image was empty.");
    }
    return fallbackUrl;
  } catch (err) {
    throw new Error(formatExportError(err));
  }
}
