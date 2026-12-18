import { useCallback, useEffect, useRef, useState } from "react";

export const MAX_CAPTURE_DIMENSION = 1600;
const JPEG_QUALITY = 0.9;
const MIN_BASE64_PAYLOAD_LENGTH = 100;

export const scaleDimensions = (
  width: number,
  height: number,
  maxDimension = MAX_CAPTURE_DIMENSION,
): { width: number; height: number } => {
  if (width <= 0 || height <= 0) {
    return { width: 640, height: 480 };
  }
  const longest = Math.max(width, height);
  if (longest <= maxDimension) {
    return { width, height };
  }
  const scale = maxDimension / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
};

const loadImage = (file: Blob): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Unable to read photo. Try again."));
    };
    img.src = objectUrl;
  });

export const normalizeImageFile = async (
  file: Blob,
): Promise<{ dataUrl: string; mimeType: string }> => {
  const img = await loadImage(file);
  const { width, height } = scaleDimensions(
    img.naturalWidth || img.width,
    img.naturalHeight || img.height,
  );
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("Unable to process photo. Try again.");
  }
  context.drawImage(img, 0, 0, width, height);
  const dataUrl = canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  const payload = dataUrl.split(",")[1] ?? "";
  if (payload.length < MIN_BASE64_PAYLOAD_LENGTH) {
    throw new Error("Unable to capture photo. Try again.");
  }
  return { dataUrl, mimeType: "image/jpeg" };
};

const photoErrorMessage = (error: unknown) =>
  error instanceof Error && error.message
    ? error.message
    : "Unable to process photo. Try again.";

export function useCamera(onError: (msg: string) => void) {
  const [processing, setProcessing] = useState(false);
  const [preview, setPreview] = useState("");
  const [base64, setBase64] = useState("");
  const [mimeType, setMimeType] = useState("");
  const requestIdRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(
    () => () => {
      mountedRef.current = false;
      requestIdRef.current += 1;
    },
    [],
  );

  const selectFile = useCallback(
    (file: Blob | null | undefined) => {
      if (!file) return;
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      onError("");
      setProcessing(true);
      normalizeImageFile(file)
        .then(({ dataUrl, mimeType: normalizedMime }) => {
          if (!mountedRef.current || requestId !== requestIdRef.current) return;
          setPreview(dataUrl);
          setBase64(dataUrl);
          setMimeType(normalizedMime);
        })
        .catch((error: unknown) => {
          if (!mountedRef.current || requestId !== requestIdRef.current) return;
          onError(photoErrorMessage(error));
        })
        .finally(() => {
          if (mountedRef.current && requestId === requestIdRef.current) {
            setProcessing(false);
          }
        });
    },
    [onError],
  );

  const clear = useCallback(() => {
    requestIdRef.current += 1;
    setProcessing(false);
    setPreview("");
    setBase64("");
    setMimeType("");
  }, []);

  return {
    processing,
    preview,
    base64,
    mimeType,
    selectFile,
    clear,
    setExistingPreview: setPreview,
  };
}

export type CameraControls = ReturnType<typeof useCamera>;
