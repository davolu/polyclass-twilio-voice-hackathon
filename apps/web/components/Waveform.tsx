"use client";

import { useEffect, useRef } from "react";

type Props = {
  active: boolean;
  listenMic?: boolean;
};

export function Waveform({ active, listenMic = false }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(active);
  activeRef.current = active;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const levels: number[] = [];
    let frame = 0;
    let analyser: AnalyserNode | null = null;
    let data: Uint8Array<ArrayBuffer> | null = null;
    let stream: MediaStream | null = null;
    let stopped = false;

    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      canvas.width = Math.max(1, Math.floor(rect.width * ratio));
      canvas.height = Math.max(1, Math.floor(rect.height * ratio));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    if (listenMic && navigator.mediaDevices?.getUserMedia) {
      void navigator.mediaDevices
        .getUserMedia({ audio: true, video: false })
        .then((media) => {
          if (stopped) {
            media.getTracks().forEach((track) => track.stop());
            return;
          }
          stream = media;
          const audio = new AudioContext();
          const source = audio.createMediaStreamSource(media);
          analyser = audio.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          data = new Uint8Array(new ArrayBuffer(analyser.fftSize));
        })
        .catch(() => {
          analyser = null;
        });
    }

    const draw = () => {
      if (stopped) return;
      frame = window.requestAnimationFrame(draw);
      let level = 0.08;
      if (analyser && data) {
        analyser.getByteTimeDomainData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i += 1) {
          const sample = ((data[i] ?? 128) - 128) / 128;
          sum += sample * sample;
        }
        level = Math.min(1, Math.sqrt(sum / data.length) * 3.2);
      } else if (activeRef.current) {
        const t = performance.now() / 1000;
        level = 0.25 + Math.abs(Math.sin(t * 6.5)) * 0.35 + Math.abs(Math.sin(t * 13)) * 0.2;
      }
      levels.push(level);
      if (levels.length > 96) levels.shift();

      const width = canvas.width;
      const height = canvas.height;
      context.clearRect(0, 0, width, height);
      const gap = Math.max(4, width / 80);
      const barWidth = Math.max(3, width / 90);
      const count = Math.max(8, Math.floor(width / (barWidth + gap)));
      const shown = levels.slice(-count);
      shown.forEach((value, index) => {
        const bar = Math.max(4, value * (height * 0.82));
        const x = index * (barWidth + gap) + gap;
        const y = (height - bar) / 2;
        const hue = activeRef.current ? "#1a73e8" : "#c4d7f5";
        context.fillStyle = index % 11 === 0 && activeRef.current ? "#d93025" : hue;
        roundRect(context, x, y, barWidth, bar, barWidth);
        context.fill();
      });
    };
    frame = window.requestAnimationFrame(draw);

    return () => {
      stopped = true;
      window.cancelAnimationFrame(frame);
      observer.disconnect();
      stream?.getTracks().forEach((track) => track.stop());
    };
  }, [listenMic]);

  return (
    <div className="wave-wrap" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}

function roundRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
}
