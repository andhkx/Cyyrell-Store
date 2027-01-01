"use client";
import { useMemo } from "react";

/** Ambient sakura petals + soft animated blobs — purely decorative, non-interactive, low opacity. */
export default function PetalsBackground() {
  const petals = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => ({
        left: (i * 61.8) % 100,
        size: 8 + ((i * 7) % 10),
        duration: 14 + ((i * 13) % 12),
        delay: -((i * 5) % 20),
        drift: ((i % 2 === 0 ? 1 : -1) * (30 + ((i * 17) % 60))).toString() + "px",
      })),
    [],
  );
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <span
        className="ambient-blob"
        style={{ top: "-120px", left: "-90px", width: 340, height: 340, background: "radial-gradient(circle, #f7b3d9, transparent 68%)" }}
      />
      <span
        className="ambient-blob"
        style={{
          top: "32%",
          right: "-130px",
          width: 380,
          height: 380,
          background: "radial-gradient(circle, #ffd3ec, transparent 66%)",
          animationDelay: "-5s",
        }}
      />
      <span
        className="ambient-blob"
        style={{
          bottom: "-150px",
          left: "18%",
          width: 360,
          height: 360,
          background: "radial-gradient(circle, #f2a1cd, transparent 68%)",
          animationDelay: "-9s",
          opacity: 0.38,
        }}
      />
      {petals.map((p, i) => (
        <span
          key={i}
          className="petal"
          style={{
            left: `${p.left}%`,
            width: p.size,
            height: p.size * 0.8,
            animationDuration: `${p.duration}s`,
            animationDelay: `${p.delay}s`,
            ["--drift" as string]: p.drift,
          }}
        />
      ))}
    </div>
  );
}
