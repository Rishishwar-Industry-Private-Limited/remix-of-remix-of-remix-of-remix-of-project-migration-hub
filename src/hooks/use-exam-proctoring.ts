import { useCallback, useEffect, useRef, useState } from "react";
import { assessCameraFrame, detectsSecondFace, detectsSound } from "@/lib/exam/rules";

export type ProctorEvent = {
  reason: "faces" | "sound" | "device";
  photoDataUrl?: string;
  photoBase64?: string;
  audioDataUrl?: string;
  audioBase64?: string;
  audioMime?: "audio/webm" | "audio/ogg" | "audio/mp4";
  at: string;
};

export function useExamProctoring(
  active: boolean,
  onViolation: (ev: ProctorEvent) => void,
  onAutoCapture?: (base64: string) => void,
) {
  const [ready, setReady] = useState(false);
  const [checking, setChecking] = useState(false);
  const [camOk, setCamOk] = useState(false);
  const [micOk, setMicOk] = useState(false);
  const [error, setError] = useState("");
  const [stream, setStream] = useState<MediaStream | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const cleanupRef = useRef<() => void>(() => {});
  const genRef = useRef(0);
  const activeRef = useRef(active);
  activeRef.current = active;
  const onViolationRef = useRef(onViolation);
  onViolationRef.current = onViolation;
  const onAutoCaptureRef = useRef(onAutoCapture);
  onAutoCaptureRef.current = onAutoCapture;
  const cooldownRef = useRef({ faces: 0, sound: 0 });
  const recentAudio = useRef<Blob[]>([]);
  const recordingMime = useRef<"audio/webm" | "audio/ogg" | "audio/mp4" | null>(null);

  const capturePhoto = useCallback((): { base64: string; dataUrl: string } | null => {
    const v = videoRef.current;
    if (!v || v.readyState < 2) return null;
    const canvas = document.createElement("canvas");
    canvas.width = v.videoWidth || 640;
    canvas.height = v.videoHeight || 480;
    canvas.getContext("2d")?.drawImage(v, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    const base64 = dataUrl.split(",")[1] ?? "";
    return base64 ? { base64, dataUrl } : null;
  }, []);

  const recordAudio = useCallback(
    (media: MediaStream | null, ms = 2500): Promise<{ base64: string; dataUrl: string; mime: "audio/webm" | "audio/ogg" | "audio/mp4" } | null> => {
      if (recordingMime.current && recentAudio.current.length) {
        const mime = recordingMime.current;
        const before = [...recentAudio.current];
        return new Promise((resolve) => setTimeout(async () => {
          const blob = new Blob([...before, ...recentAudio.current.slice(-2)], { type: mime });
          const bytes = new Uint8Array(await blob.arrayBuffer());
          let binary = ""; for (const byte of bytes) binary += String.fromCharCode(byte);
          const base64 = btoa(binary);
          resolve({ base64, dataUrl: `data:${mime};base64,${base64}`, mime });
        }, 700));
      }
      if (!media || typeof MediaRecorder === "undefined") return Promise.resolve(null);
      const track = media.getAudioTracks()[0];
      if (!track) return Promise.resolve(null);
      const mime = (["audio/webm", "audio/ogg", "audio/mp4"] as const).find((m) => MediaRecorder.isTypeSupported(m));
      if (!mime) return Promise.resolve(null);
      return new Promise((resolve) => {
        const chunks: Blob[] = [];
        const rec = new MediaRecorder(new MediaStream([track]), { mimeType: mime });
        rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        rec.onstop = async () => {
          const blob = new Blob(chunks, { type: mime });
          const buf = new Uint8Array(await blob.arrayBuffer());
          let bin = "";
          for (let i = 0; i < buf.length; i++) bin += String.fromCharCode((buf[i] ?? 0));
          if (!buf.length) { resolve(null); return; }
          const base64 = btoa(bin);
          resolve({ base64, dataUrl: `data:${mime};base64,${base64}`, mime });
        };
        rec.onerror = () => resolve(null);
        rec.start();
        setTimeout(() => { if (rec.state !== "inactive") rec.stop(); }, ms);
      });
    },
    [],
  );

  const stop = useCallback(() => {
    genRef.current++;
    cleanupRef.current();
    cleanupRef.current = () => {};
    setReady(false);
    setChecking(false);
    setCamOk(false);
    setMicOk(false);
    setStream(null);
  }, []);

  const prepare = useCallback(async () => {
    stop();
    setChecking(true);
    setError("");
    const ticket = genRef.current;
    let media: MediaStream | null = null;
    let audio: AudioContext | null = null;
    let detector: import("@mediapipe/tasks-vision").FaceDetector | null = null;
    let pollTimer: ReturnType<typeof setInterval> | undefined;
    let autoCapTimer: ReturnType<typeof setInterval> | undefined;
    let video: HTMLVideoElement | null = null;
    let recorder: MediaRecorder | null = null;

    const release = () => {
      if (pollTimer) clearInterval(pollTimer);
      if (autoCapTimer) clearInterval(autoCapTimer);
      if (recorder && recorder.state !== "inactive") recorder.stop();
      recordingMime.current = null; recentAudio.current = [];
      media?.getTracks().forEach((t) => t.stop());
      if (audio) void audio.close().catch(() => {});
      detector?.close();
      if (video) { video.pause(); video.srcObject = null; }
    };
    cleanupRef.current = release;

    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("unsupported");
      media = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480 },
        audio: { echoCancellation: true, noiseSuppression: true },
      });
      if (ticket !== genRef.current) { release(); return; }

      const cameraTrack = media.getVideoTracks()[0];
      const microphoneTrack = media.getAudioTracks()[0];
      if (!cameraTrack || !microphoneTrack || cameraTrack.readyState !== "live" || microphoneTrack.readyState !== "live") throw new Error("Devices unavailable");

      audio = new AudioContext();
      await audio.resume();
      const analyser = audio.createAnalyser();
      analyser.fftSize = 2048;
      audio.createMediaStreamSource(media).connect(analyser);
      const mime = (["audio/webm","audio/ogg","audio/mp4"] as const).find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m));
      if (!mime) throw new Error("Audio evidence recording unavailable");
      recorder = new MediaRecorder(new MediaStream(media.getAudioTracks()), { mimeType: mime });
      recordingMime.current = mime;
      recorder.ondataavailable = (event) => { if (event.data.size) { recentAudio.current.push(event.data); if (recentAudio.current.length > 8) recentAudio.current.splice(1, 1); } };
      recorder.start(500);
      setMicOk(true);

      const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
      const files = await FilesetResolver.forVisionTasks("https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.2.3/wasm");
      detector = await FaceDetector.createFromOptions(files, {
        baseOptions: { modelAssetPath: "/vision/face-detector.tflite" },
        runningMode: "VIDEO",
        minDetectionConfidence: 0.65,
      });
      if (ticket !== genRef.current) { release(); return; }

      video = document.createElement("video");
      videoRef.current = video;
      video.muted = true;
      video.playsInline = true;
      video.srcObject = media;
      await video.play();
      if (ticket !== genRef.current) { release(); return; }

      detector.detectForVideo(video, performance.now());
      await new Promise((r) => setTimeout(r, 700));
      if (ticket !== genRef.current) { release(); return; }

      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = Math.max(90, Math.round((video.videoHeight / (video.videoWidth || 160)) * 160));
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx || !video.videoWidth) throw new Error("unsupported");
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let luma = 0;
      let lumaSq = 0;
      const n = pixels.length / 4;
      for (let i = 0; i < pixels.length; i += 4) {
        const v = (0.2126 * (pixels[i] ?? 0) + 0.7152 * (pixels[i + 1] ?? 0) + 0.0722 * (pixels[i + 2] ?? 0)) / 255;
        luma += v;
        lumaSq += v * v;
      }
      const meanLuma = luma / n;
      const contrast = Math.sqrt(Math.max(0, lumaSq / n - meanLuma * meanLuma));
      const preflight = assessCameraFrame({
        meanLuma,
        contrast,
        faces: detector.detectForVideo(video, performance.now()).detections.length,
      });

      if (preflight !== "ready") {
        setError(
          preflight === "unusable-frame"
            ? "Camera image is dark or covered. Remove any cover, improve lighting, and retry."
            : preflight === "no-face"
              ? "No face detected. Sit clearly in front of the camera and retry."
              : "More than one person detected. Only the applicant should be in front of the camera.",
        );
        release();
        cleanupRef.current = () => {};
        return;
      }

      setCamOk(true);
      setStream(media);
      setReady(true);
      window.__lovableEvents?.track?.("project.exam_device_check", { outcome: "passed", camera_access: true, microphone_access: true });

      const samples = new Float32Array(analyser.fftSize);
      media.getTracks().forEach((t) =>
        t.addEventListener("ended", () => {
          if (activeRef.current) onViolationRef.current({ reason: "device", at: new Date().toISOString() });
        }),
      );

      // Periodic automatic photo capture every 60 seconds during active exam
      autoCapTimer = setInterval(() => {
        if (!activeRef.current) return;
        const snap = capturePhoto();
        if (snap && onAutoCaptureRef.current) onAutoCaptureRef.current(snap.base64);
      }, 60_000);

      pollTimer = setInterval(() => {
        if (!activeRef.current || !video || !detector || !audio) return;
        if (audio.state !== "running" || media?.getTracks().some((t) => t.readyState !== "live" || t.muted)) {
          onViolationRef.current({ reason: "device", at: new Date().toISOString() });
          return;
        }
        try {
          if (Date.now() >= cooldownRef.current.faces && video.readyState >= 2 && detectsSecondFace(detector.detectForVideo(video, performance.now()).detections.length)) {
            cooldownRef.current.faces = Date.now() + 15_000;
            const snap = capturePhoto();
            onViolationRef.current({
              reason: "faces",
              ...(snap ? { photoDataUrl: snap.dataUrl, photoBase64: snap.base64 } : {}),
              at: new Date().toISOString(),
            });
          }
          analyser.getFloatTimeDomainData(samples);
          if (Date.now() >= cooldownRef.current.sound && detectsSound(samples)) {
            cooldownRef.current.sound = Date.now() + 15_000;
            const snap = capturePhoto();
            void recordAudio(media, 2500).then((clip) => {
              onViolationRef.current({
                reason: "sound",
                ...(snap ? { photoDataUrl: snap.dataUrl, photoBase64: snap.base64 } : {}),
                ...(clip ? { audioDataUrl: clip.dataUrl, audioBase64: clip.base64, audioMime: clip.mime } : {}),
                at: new Date().toISOString(),
              });
            });
          }
        } catch {
          onViolationRef.current({ reason: "device", at: new Date().toISOString() });
        }
      }, 350);
    } catch {
      release();
      if (ticket === genRef.current) {
        window.__lovableEvents?.track?.("project.exam_device_check", { outcome: "failed", camera_access: false, microphone_access: false });
        setError("Camera, microphone, or face detection is unavailable. Please allow browser permissions and retry.");
      }
    } finally {
      if (ticket === genRef.current) setChecking(false);
    }
  }, [capturePhoto, recordAudio, stop]);

  useEffect(() => () => { genRef.current++; cleanupRef.current(); }, []);

  return { prepare, stop, ready, checking, camOk, micOk, error, stream, capturePhoto };
}