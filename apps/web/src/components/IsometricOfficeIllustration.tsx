import React from "react";
import cutawayImg from "../assets/isometric_cutaway_pixel_art.png";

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
      <div
        onClick={onExploreOffice}
        className="relative w-full max-w-[660px] aspect-[580/470] cursor-pointer group"
        title="Explore Daftar Living Office"
      >
        <img
          src={cutawayImg}
          alt="Daftar Living Pixel Office Isometric Cutaway"
          className="w-full h-full object-contain pixelated select-none transition-transform duration-300 group-hover:scale-[1.01]"
          style={{ imageRendering: "pixelated" }}
        />
      </div>
    </div>
  );
};
