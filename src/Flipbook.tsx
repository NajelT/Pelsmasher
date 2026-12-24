import { useEffect, useRef } from "react";

// Plays the drawn frames of an atlas in random order, so no loop is ever seen.
// With "wild" every frame is also mirrored, tilted and resized at random.
export function Flipbook({
  className,
  columns,
  frames,
  intervalMs,
  rows,
  src,
  wild = false
}: {
  className: string;
  columns: number;
  frames: number;
  intervalMs: number;
  rows: number;
  src: string;
  wild?: boolean;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

    let frame = 0;
    const timer = window.setInterval(() => {
      const element = ref.current;
      if (!element) return;

      // Any frame but the one on screen.
      frame = (frame + 1 + Math.floor(Math.random() * (frames - 1))) % frames;
      const column = frame % columns;
      const row = Math.floor(frame / columns);
      element.style.backgroundPosition = `${(column / (columns - 1)) * 100}% ${(row / (rows - 1)) * 100}%`;

      const flip = Math.random() < 0.5 ? -1 : 1;
      if (wild) {
        const scale = 0.8 + Math.random() * 0.45;
        const tilt = Math.random() * 50 - 25;
        element.style.scale = `${flip * scale} ${scale}`;
        element.style.rotate = `${tilt}deg`;
      }
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [columns, frames, intervalMs, rows, wild]);

  return (
    <span
      ref={ref}
      aria-hidden="true"
      className={className}
      style={{
        backgroundImage: `url("${src}")`,
        backgroundSize: `${columns * 100}% ${rows * 100}%`
      }}
    />
  );
}
