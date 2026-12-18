import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MediaSlot } from "../components/TastingFormSections";
import { TastingForm } from "../components/TastingForm";
import {
  MAX_CAPTURE_DIMENSION,
  normalizeImageFile,
  scaleDimensions,
  type CameraControls,
} from "./useCamera";

const makeCamera = (
  overrides: Partial<CameraControls> = {},
): CameraControls => ({
  processing: false,
  preview: "",
  base64: "",
  mimeType: "",
  selectFile: () => {},
  clear: () => {},
  setExistingPreview: () => {},
  ...overrides,
});

const emptyForm = {
  name: "",
  maker: "",
  date: "",
  score: "",
  style: "",
  heatUser: "",
  heatVendor: "",
  tastingNotesUser: "",
  tastingNotesVendor: "",
  productUrl: "",
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("scaleDimensions", () => {
  it("keeps images at or below the max capture dimension unchanged", () => {
    expect(scaleDimensions(1200, 900)).toEqual({ width: 1200, height: 900 });
    expect(
      scaleDimensions(MAX_CAPTURE_DIMENSION, MAX_CAPTURE_DIMENSION),
    ).toEqual({
      width: MAX_CAPTURE_DIMENSION,
      height: MAX_CAPTURE_DIMENSION,
    });
  });

  it("scales landscape and portrait photos proportionally to the max edge", () => {
    expect(scaleDimensions(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(scaleDimensions(3024, 4032)).toEqual({ width: 1200, height: 1600 });
  });

  it("falls back to safe default dimensions for non-positive sizes", () => {
    expect(scaleDimensions(0, 0)).toEqual({ width: 640, height: 480 });
    expect(scaleDimensions(-10, 480)).toEqual({ width: 640, height: 480 });
  });
});

describe("normalizeImageFile", () => {
  it("decodes an image blob, scales it onto a JPEG canvas, and revokes the object URL", async () => {
    const revokeSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:tasting-photo");

    const drawImage = vi.fn();
    const fakePayload = "A".repeat(160);
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn(() => ({ drawImage })),
      toDataURL: vi.fn(() => `data:image/jpeg;base64,${fakePayload}`),
    };
    vi.stubGlobal("document", {
      createElement: vi.fn((tag: string) => {
        if (tag === "canvas") return fakeCanvas;
        throw new Error(`Unexpected element: ${tag}`);
      }),
    });

    class FakeImage {
      naturalWidth = 4000;
      naturalHeight = 2000;
      width = 4000;
      height = 2000;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        this.onload?.();
      }
    }
    vi.stubGlobal("Image", FakeImage);

    const result = await normalizeImageFile(
      new Blob(["raw-photo"], { type: "image/heic" }),
    );
    expect(result).toEqual({
      dataUrl: `data:image/jpeg;base64,${fakePayload}`,
      mimeType: "image/jpeg",
    });
    expect(fakeCanvas.width).toBe(1600);
    expect(fakeCanvas.height).toBe(800);
    expect(drawImage).toHaveBeenCalledOnce();
    expect(revokeSpy).toHaveBeenCalledWith("blob:tasting-photo");
  });

  it("revokes the object URL and surfaces a clear error when decoding fails", async () => {
    const revokeSpy = vi
      .spyOn(URL, "revokeObjectURL")
      .mockImplementation(() => {});
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:corrupt-photo");

    class BrokenImage {
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        this.onerror?.();
      }
    }
    vi.stubGlobal("Image", BrokenImage);

    await expect(
      normalizeImageFile(new Blob(["bad"], { type: "image/jpeg" })),
    ).rejects.toThrow("Unable to read photo. Try again.");
    expect(revokeSpy).toHaveBeenCalledWith("blob:corrupt-photo");
  });
});

describe("MediaSlot and TastingForm native capture markup", () => {
  it("renders native rear-camera file inputs instead of WebRTC video elements", () => {
    const html = renderToStaticMarkup(
      createElement(MediaSlot, {
        label: "Product",
        icon: "📷",
        camera: makeCamera(),
      }),
    );
    expect(html).toContain('type="file"');
    expect(html).toContain('accept="image/*"');
    expect(html).toContain('capture="environment"');
    expect(html).not.toContain("<video");
  });

  it("shows preview image and remove control once a photo is captured", () => {
    const html = renderToStaticMarkup(
      createElement(MediaSlot, {
        label: "Ingredients",
        icon: "📋",
        camera: makeCamera({ preview: "data:image/jpeg;base64,abc" }),
        small: true,
      }),
    );
    expect(html).toContain('src="data:image/jpeg;base64,abc"');
    expect(html).toContain('aria-label="Remove Ingredients photo"');
    expect(html).not.toContain('type="file"');
  });

  it("renders modal error messages inside TastingForm", () => {
    const html = renderToStaticMarkup(
      createElement(TastingForm, {
        formMode: "add",
        form: emptyForm,
        setForm: () => {},
        manualFields: { value: false, set: () => {} },
        mediaExpanded: { value: true, set: () => {} },
        submitStatus: "idle",
        viewingRecord: null,
        productType: "sauce",
        errorMessage: "Unable to read photo. Try again.",
        onSubmit: () => {},
        onClose: () => {},
        onError: () => {},
      }),
    );
    expect(html).toContain(
      '<div class="error-banner">Unable to read photo. Try again.</div>',
    );
    expect(html.match(/capture="environment"/g)).toHaveLength(3);
  });
});
