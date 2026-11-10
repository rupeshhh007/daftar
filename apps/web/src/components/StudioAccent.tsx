import { useState } from "react";

export function StudioAccent({ className = "" }: { className?: string }) {
  const [unavailable, setUnavailable] = useState(false);
  if (unavailable) return null;
  return <img className={`studio-accent ${className}`} src="/assets/studio/connected-loop.webp"
    alt="" aria-hidden="true" width={1536} height={1024} decoding="async" draggable={false}
    onError={() => setUnavailable(true)} />;
}
