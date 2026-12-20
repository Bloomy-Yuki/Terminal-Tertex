import type { ImageAddon } from "@xterm/addon-image";
import type { Terminal } from "@xterm/xterm";
import { describe, expect, it, vi } from "vitest";
import {
  type ImageDimensions,
  devicePixelDimensions,
  devicePixelReport,
  sharpImages,
} from "../../../src/terminal/image-hidpi.js";

// A display with a device pixel ratio of 2: 80 × 24 cells of 8.5 × 17 CSS pixels.
const DIMENSIONS: ImageDimensions = {
  css: {
    canvas: { width: 680, height: 408 },
    cell: { width: 8.5, height: 17 },
  },
  device: {
    canvas: { width: 1360, height: 816 },
    cell: { width: 17, height: 34 },
  },
};

class FakeRenderer {
  public get dimensions(): ImageDimensions | undefined {
    return DIMENSIONS;
  }
}

function fakeTerminal(): {
  terminal: Terminal;
  input: ReturnType<typeof vi.fn>;
  handler: () => ((params: (number | number[])[]) => boolean) | undefined;
  disposed: () => boolean;
} {
  let handler: ((params: (number | number[])[]) => boolean) | undefined,
    disposed = false;
  const input = vi.fn();
  const terminal = {
    input,
    parser: {
      registerCsiHandler: (
        _id: unknown,
        callback: (params: (number | number[])[]) => boolean,
      ): { dispose: () => void } => {
        handler = callback;
        return {
          dispose: (): void => {
            disposed = true;
          },
        };
      },
    },
  } as unknown as Terminal;
  return { disposed: () => disposed, handler: () => handler, input, terminal };
}

describe("devicePixelDimensions", () => {
  it("puts device pixels where the add-on reads CSS pixels", () => {
    const dimensions = devicePixelDimensions(DIMENSIONS);
    expect(dimensions.css.canvas).toEqual({ width: 1360, height: 816 });
    expect(dimensions.css.cell).toEqual({ width: 17, height: 34 });
    expect(dimensions.device).toBe(DIMENSIONS.device);
  });
});

describe("devicePixelReport", () => {
  it("reports the text area and the cell in device pixels", () => {
    expect(devicePixelReport(14, DIMENSIONS)).toBe("\u001b[4;816;1360t");
    expect(devicePixelReport(16, DIMENSIONS)).toBe("\u001b[6;34;17t");
  });

  it("leaves every other window operation to xterm.js", () => {
    expect(devicePixelReport(18, DIMENSIONS)).toBeNull();
    expect(devicePixelReport(undefined, DIMENSIONS)).toBeNull();
  });
});

describe("sharpImages", () => {
  it("gives the add-on's renderer device pixels and answers pixel reports", () => {
    const renderer = new FakeRenderer(),
      addon = { _renderer: renderer } as unknown as ImageAddon,
      { terminal, input, handler, disposed } = fakeTerminal(),
      sharp = sharpImages(terminal, addon);
    expect(renderer.dimensions?.css.cell).toEqual({ width: 17, height: 34 });
    expect(handler()?.([14])).toBe(true);
    expect(input).toHaveBeenCalledWith("\u001b[4;816;1360t", false);
    expect(handler()?.([18])).toBe(false);

    sharp.dispose();
    expect(disposed()).toBe(true);
    expect(renderer.dimensions?.css.cell).toEqual({ width: 8.5, height: 17 });
  });

  it("does nothing for an add-on without a renderer", () => {
    const { terminal, handler } = fakeTerminal();
    sharpImages(terminal, {} as unknown as ImageAddon).dispose();
    expect(handler()).toBeUndefined();
  });
});
