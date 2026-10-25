import React from "react";

interface IsometricOfficeIllustrationProps {
  className?: string;
  onExploreOffice?: () => void;
}

export const IsometricOfficeIllustration: React.FC<IsometricOfficeIllustrationProps> = ({
  className = "",
  onExploreOffice,
}) => {
  return (
    <div
      className={`relative select-none w-full min-w-0 max-w-full flex items-center justify-center ${className}`}
    >
      <button
        type="button"
        onClick={onExploreOffice}
        className="relative w-full max-w-[660px] aspect-[4/3] cursor-pointer group"
        title="Explore Daftar Living Office"
      >
        <img
          src="/assets/studio/office-diorama.webp"
          alt="Daftar Living Pixel Office Isometric Cutaway"
          className="w-full h-full object-contain pixelated select-none transition-transform duration-300 group-hover:scale-[1.01]"
          style={{ imageRendering: "pixelated" }}
        />
      </button>
    </div>
  );
};
