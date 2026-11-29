"use client";

import { useEffect, useRef, useState } from "react";

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
type DetectorClass = new (options: { formats: string[] }) => Detector;

/** Reads QR codes from the camera. The browser's own reader where there is one (Chrome, Android);
 *  otherwise jsQR, loaded only then. The same code isn't sent twice within a few seconds. */
export function DoorScanner({ onScan, paused }: { onScan: (text: string) => void; paused: boolean }) {
  const video = useRef<HTMLVideoElement>(null);
  const [on, setOn] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const last = useRef<{ text: string; at: number } | null>(null);
  const handler = useRef(onScan);
  const hold = useRef(paused);
  useEffect(() => { handler.current = onScan; hold.current = paused; });

  useEffect(() => {
    if (!on) return;
    let stream: MediaStream | null = null;
    let stopped = false;
    let timer: number | undefined;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        const v = video.current;
        if (stopped || !v) { stream.getTracks().forEach((t) => t.stop()); return; }
        v.srcObject = stream;
        await v.play();
        const Native = (window as unknown as { BarcodeDetector?: DetectorClass }).BarcodeDetector;
        let read: (el: HTMLVideoElement) => Promise<string | null>;
        if (Native) {
          const detector = new Native({ formats: ["qr_code"] });
          read = async (el) => (await detector.detect(el))[0]?.rawValue ?? null;
        } else {
          const { default: jsQR } = await import("jsqr");
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
          read = async (el) => {
            const scale = Math.min(1, 720 / Math.max(el.videoWidth, el.videoHeight));
            canvas.width = Math.round(el.videoWidth * scale); canvas.height = Math.round(el.videoHeight * scale);
            if (!canvas.width || !canvas.height) return null;
            ctx.drawImage(el, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            return jsQR(img.data, img.width, img.height, { inversionAttempts: "dontInvert" })?.data ?? null;
          };
        }
        const tick = async () => {
          if (stopped) return;
          if (!hold.current && v.readyState >= 2) {
            try {
              const text = await read(v);
              const now = Date.now();
              if (text && !(last.current?.text === text && now - last.current.at < 4000)) {
                last.current = { text, at: now };
                handler.current(text);
              }
            } catch { /* an unreadable frame; try the next one */ }
          }
          timer = window.setTimeout(tick, 180);
        };
        tick();
      } catch (e) {
        setError(e instanceof DOMException && e.name === "NotAllowedError"
          ? "The camera is blocked for this site. Allow it in your browser's settings, or type codes below."
          : "The camera didn't start. Type codes below instead.");
        setOn(false);
      }
    })();
    return () => { stopped = true; window.clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [on]);

  return (
    <div className="space-y-3">
      <div className={`relative overflow-hidden rounded-lg border border-line bg-ink ${on ? "" : "hidden"}`}>
        <video ref={video} muted playsInline aria-label="Camera view for scanning tickets" className="aspect-[4/3] w-full object-cover" />
        <span aria-hidden="true" className="pointer-events-none absolute inset-[18%] rounded-lg border-4 border-white/80" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={`btn ${on ? "btn-secondary" : "btn-primary"}`} onClick={() => { setError(null); setOn(!on); }}>
          {on ? "Stop the camera" : "Scan tickets with the camera"}
        </button>
        {on && <span className="meta" aria-live="polite">{paused ? "Checking…" : "Point the camera at a ticket's QR code."}</span>}
      </div>
      {error && <p role="alert" className="rounded-md bg-yellow-wash px-3 py-2 text-sm text-yellow-ink">{error}</p>}
    </div>
  );
}
