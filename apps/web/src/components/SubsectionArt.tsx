interface SubsectionArtProps {
  kind: "folio" | "recorder" | "planner" | "controls" | "directory";
  className?: string;
}

export function SubsectionArt({ kind, className = "" }: SubsectionArtProps) {
  return (
    <figure
      className={`subsection-art art-${kind} ${className}`}
      aria-hidden="true"
    >
      <img
        src={`/assets/studio/section-${kind}.webp`}
        alt=""
        width={1536}
        height={1024}
        loading="lazy"
        decoding="async"
      />
    </figure>
  );
}
