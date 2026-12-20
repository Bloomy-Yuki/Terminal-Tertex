import type { ImageAddon } from "@xterm/addon-image";
import type { IDisposable, Terminal } from "@xterm/xterm";

interface Size {
  readonly width: number;
  readonly height: number;
}

/** The part of xterm.js's render dimensions that the image add-on reads. */
export interface ImageDimensions {
  readonly css: { readonly canvas: Size; readonly cell: Size };
  readonly device: { readonly canvas: Size; readonly cell: Size };
}

/**
 * The dimensions as the image add-on should see them: device pixels wherever
 * it reads CSS pixels.
 *
 * The add-on sizes its canvas, its cells and the Sixel geometry it reports in
 * CSS pixels, so on a display with a device pixel ratio of 2 an image has half
 * the screen's resolution and is scaled up, blurred. In device pixels its
 * canvas has the screen's resolution, a Sixel pixel is a screen pixel, and the
 * stylesheet scales the canvas back to the screen element's CSS size.
 */
export function devicePixelDimensions<T extends ImageDimensions>(
  dimensions: T,
): T {
  return {
    ...dimensions,
    css: {
      ...dimensions.css,
      canvas: dimensions.device.canvas,
      cell: dimensions.device.cell,
    },
  };
}

/** The reply to a window report request (CSI 14 t, CSI 16 t) in device pixels, or `null` for other requests. */
export function devicePixelReport(
  request: number | number[] | undefined,
  dimensions: ImageDimensions,
): string | null {
  const { canvas, cell } = dimensions.device;
  switch (request) {
    case 14:
      return `\u001b[4;${canvas.height.toFixed(0)};${canvas.width.toFixed(0)}t`;
    case 16:
      return `\u001b[6;${cell.height.toFixed(0)};${cell.width.toFixed(0)}t`;
    default:
      return null;
  }
}

/**
 * Makes the image add-on draw at the screen's resolution. Its renderer reads
 * device-pixel dimensions, and the terminal reports its pixel size in device
 * pixels too, so programs make images of the screen's resolution.
 */
export function sharpImages(
  terminal: Terminal,
  addon: ImageAddon,
): IDisposable {
  // The add-on keeps its renderer private; the image layer is all of it.
  const renderer = (addon as unknown as { _renderer?: object })._renderer;
  const descriptor =
    renderer === undefined
      ? undefined
      : Object.getOwnPropertyDescriptor(
          Object.getPrototypeOf(renderer) as object,
          "dimensions",
        );
  if (renderer === undefined || descriptor?.get === undefined) {
    return { dispose(): void {} };
  }
  const dimensions = (): ImageDimensions | undefined =>
    descriptor.get?.call(renderer) as ImageDimensions | undefined;
  Object.defineProperty(renderer, "dimensions", {
    configurable: true,
    get(): ImageDimensions | undefined {
      const current = dimensions();
      return current === undefined ? current : devicePixelDimensions(current);
    },
  });
  // Runs before xterm.js's own handler, which answers in CSS pixels.
  const reports = terminal.parser.registerCsiHandler(
    { final: "t" },
    (params) => {
      const current = dimensions();
      const reply =
        current === undefined ? null : devicePixelReport(params[0], current);
      if (reply === null) {
        return false;
      }
      terminal.input(reply, false);
      return true;
    },
  );
  return {
    dispose(): void {
      reports.dispose();
      Reflect.deleteProperty(renderer, "dimensions");
    },
  };
}
