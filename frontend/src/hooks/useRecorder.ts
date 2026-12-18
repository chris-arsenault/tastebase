import { useCallback, useEffect, useRef, useState } from "react";

export type RecorderControls = ReturnType<typeof useRecorder>;

const recorderErrorMessage = (error: unknown) => {
  const name = error instanceof DOMException ? error.name : "";
  if (name === "NotAllowedError" || name === "SecurityError") {
    return "Microphone permission was denied.";
  }
  if (name === "NotFoundError") {
    return "No microphone was found on this device.";
  }
  if (name === "NotReadableError") {
    return "Microphone is busy in another app.";
  }
  return "Microphone access denied or unavailable.";
};

const createActiveRecorder = (
  stream: MediaStream,
  onComplete: (chunks: Blob[], mimeType: string) => void,
) => {
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  recorder.onstop = () => onComplete(chunks, recorder.mimeType);
  recorder.start();
  return recorder;
};

export function useRecorder(onError: (msg: string) => void) {
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(true);
  const [isRecording, setIsRecording] = useState(false);
  const [audioUrl, setAudioUrl] = useState("");
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [audioMimeType, setAudioMimeType] = useState("");

  const stopTracks = useCallback(() => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(
    () => () => {
      mountedRef.current = false;
      recorderRef.current?.stop();
      stopTracks();
    },
    [stopTracks],
  );

  const finishRecording = (
    chunks: Blob[],
    mimeType: string,
    stream: MediaStream,
  ) => {
    stream.getTracks().forEach((track) => track.stop());
    if (streamRef.current === stream) streamRef.current = null;
    if (!mountedRef.current) return;
    const blob = new Blob(chunks, { type: mimeType });
    setAudioBlob(blob);
    setAudioMimeType(mimeType || "audio/webm");
    setAudioUrl(URL.createObjectURL(blob));
  };

  const start = () => {
    onError("");
    stopTracks();
    navigator.mediaDevices
      .getUserMedia({ audio: true })
      .then((stream) => {
        if (!mountedRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        recorderRef.current = createActiveRecorder(stream, (chunks, mime) =>
          finishRecording(chunks, mime, stream),
        );
        streamRef.current = stream;
        setIsRecording(true);
      })
      .catch((error: unknown) => {
        if (mountedRef.current) onError(recorderErrorMessage(error));
      });
  };

  const stop = useCallback(() => {
    recorderRef.current?.stop();
    setIsRecording(false);
  }, []);

  const clear = useCallback(() => {
    setAudioUrl("");
    setAudioBlob(null);
    setAudioMimeType("");
  }, []);

  return {
    isRecording,
    audioUrl,
    audioBlob,
    audioMimeType,
    start,
    stop,
    clear,
  };
}
