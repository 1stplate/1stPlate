"use client";

import { findBarcode } from "@/lib/food";
import { useEffect, useRef, useState } from "react";
import { Button, ErrorText, Input } from "@/components/ui";

const FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];

type Detector = { detect: (source: HTMLVideoElement) => Promise<{ rawValue: string; format: string }[]> };

/** UPC-E is UPC-A with zeros squeezed out; foods are stored under the full code. */
export function expandUpcE(code: string) {
  if (!/^[01]\d{7}$/.test(code)) return code;
  const [s, a, b, c, d, e, f, check] = code;
  const middle =
    f === "0" || f === "1" || f === "2"
      ? `${a}${b}${f}0000${c}${d}${e}`
      : f === "3"
        ? `${a}${b}${c}00000${d}${e}`
        : f === "4"
          ? `${a}${b}${c}${d}00000${e}`
          : `${a}${b}${c}${d}${e}0000${f}`;
  return `${s}${middle}${check}`;
}

/** The browser's own detector where it reads food barcodes; ZXing (served from public/zxing) everywhere else. */
async function makeDetector(): Promise<Detector> {
  const native = (globalThis as { BarcodeDetector?: { new (o: { formats: string[] }): Detector; getSupportedFormats(): Promise<string[]> } })
    .BarcodeDetector;
  if (native && (await native.getSupportedFormats()).includes("ean_13")) return new native({ formats: FORMATS });
  const { BarcodeDetector, setZXingModuleOverrides } = await import("barcode-detector/ponyfill");
  setZXingModuleOverrides({ locateFile: (file: string, prefix: string) => (file.endsWith(".wasm") ? "/zxing/zxing_reader.wasm" : prefix + file) });
  return new BarcodeDetector({ formats: FORMATS as never });
}

/** Reads a barcode with the camera, or lets the user type it. */
export function BarcodeScanner({ onScan, onClose }: { onScan: (code: string) => void; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<string>();
  const [typed, setTyped] = useState("");

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
        // Closed while the camera was starting: turn it off again.
        if (stopped || !video.current) return stream.getTracks().forEach((t) => t.stop());
        video.current.srcObject = stream;
        await video.current.play();
        const detector = await makeDetector();
        const look = async () => {
          if (stopped || !video.current) return;
          const [found] = await detector.detect(video.current).catch(() => []);
          if (found && !stopped) {
            stopped = true;
            return onScan(found.format === "upc_e" ? expandUpcE(found.rawValue) : found.rawValue);
          }
          timer = setTimeout(look, 200);
        };
        void look();
      } catch (e) {
        if (stopped) return;
        setProblem(
          e instanceof DOMException && e.name === "NotAllowedError"
            ? "Camera access is off. Allow it in your browser, or type the barcode."
            : "Could not start the camera. Type the barcode instead.",
        );
      }
    })();
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onScan]);

  return (
    <div className="flex flex-col gap-3">
      {!problem && (
        <div className="relative overflow-hidden rounded-lg bg-black">
          <video ref={video} muted playsInline className="aspect-[4/3] max-h-72 w-full object-cover" />
          <span className="pointer-events-none absolute inset-x-8 top-1/2 h-0.5 -translate-y-1/2 bg-accent/80" />
        </div>
      )}
      <ErrorText>{problem}</ErrorText>
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const code = typed.replace(/\D/g, "");
          if (code.length >= 8) onScan(code);
        }}
      >
        <Input inputMode="numeric" aria-label="Barcode" placeholder="Or type the barcode" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <Button type="submit" variant="secondary" disabled={typed.replace(/\D/g, "").length < 8}>
          Look up
        </Button>
        <Button type="button" variant="secondary" onClick={onClose}>
          Cancel
        </Button>
      </form>
    </div>
  );
}

/** Foods with a scanned barcode. A short UPC-E code is tried written out in full too. */
export async function findScanned(code: string) {
  const found = await findBarcode(code);
  return found.length === 0 && code.length === 8 ? findBarcode(expandUpcE(code)) : found;
}
