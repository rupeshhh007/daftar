import React from "react";
import managerAvatar from "../assets/avatars/manager.png";
import pmAvatar from "../assets/avatars/product_manager.png";
import engineerAvatar from "../assets/avatars/engineer.png";
import reviewerAvatar from "../assets/avatars/reviewer.png";

interface AgentPixelAvatarProps {
  role: string;
  size?: number | "xs" | "sm" | "md" | "lg";
  className?: string;
  isWorking?: boolean;
  variant?: "full" | "face";
}

export const AgentPixelAvatar: React.FC<AgentPixelAvatarProps> = ({
  role,
  size = 40,
  className = "",
  isWorking = false,
  variant = "face",
}) => {
  const normRole = role.toUpperCase();
  const pixelSize =
    typeof size === "number"
      ? size
      : size === "xs"
      ? 18
      : size === "sm"
      ? 24
      : size === "md"
      ? 32
      : size === "lg"
      ? 48
      : 40;

  if (variant === "face") {
    let src = managerAvatar;
    if (normRole === "PRODUCT_MANAGER" || normRole === "PM") src = pmAvatar;
    else if (normRole === "ENGINEER") src = engineerAvatar;
    else if (normRole === "REVIEWER") src = reviewerAvatar;

    return (
      <img
        src={src}
        alt={`${role} portrait`}
        width={pixelSize}
        height={pixelSize}
        className={`inline-block select-none pixelated object-contain shrink-0 ${className}`}
        style={{ imageRendering: "pixelated" }}
      />
    );
  }

  // Color palette for full avatar body
  const skinColor = "#fed7aa";
  const hairColor =
    normRole === "MANAGER"
      ? "#09090b"
      : normRole === "PRODUCT_MANAGER"
      ? "#78350f"
      : normRole === "ENGINEER"
      ? "#18181b"
      : "#1e1b4b";

  const shirtColor =
    normRole === "MANAGER"
      ? "#0f172a"
      : normRole === "PRODUCT_MANAGER"
      ? "#15803d"
      : normRole === "ENGINEER"
      ? "#18181b"
      : "#6b21a8";

  const pantsColor =
    normRole === "MANAGER"
      ? "#0f172a"
      : normRole === "PRODUCT_MANAGER"
      ? "#1e293b"
      : normRole === "ENGINEER"
      ? "#18181b"
      : "#1e1b4b";

  return (
    <svg
      viewBox="0 0 36 44"
      width={pixelSize}
      height={Math.round((pixelSize * 44) / 36)}
      className={`inline-block select-none ${className}`}
      style={{ shapeRendering: "crispEdges" }}
      aria-label={`${role} avatar`}
    >
      {/* Background shadow */}
      <rect x="8" y="41" width="20" height="2" fill="rgba(0,0,0,0.3)" />

      {/* Legs & Shoes */}
      <rect x="11" y="32" width="5" height="8" fill={pantsColor} />
      <rect x="20" y="32" width="5" height="8" fill={pantsColor} />
      <rect x="10" y="39" width="6" height="3" fill="#020617" />
      <rect x="20" y="39" width="6" height="3" fill="#020617" />

      {/* Torso / Jacket */}
      <rect x="10" y="18" width="16" height="15" fill={shirtColor} />

      {/* Belt */}
      <rect x="11" y="31" width="14" height="2" fill="#09090b" />
      <rect x="16" y="31" width="4" height="2" fill="#d4d4d8" />

      {/* Role-specific Chest / Accessories */}
      {normRole === "MANAGER" && (
        <>
          {/* White shirt collar */}
          <rect x="15" y="18" width="2" height="3" fill="#ffffff" />
          <rect x="19" y="18" width="2" height="3" fill="#ffffff" />
          {/* Crimson tie */}
          <rect x="17" y="19" width="2" height="7" fill="#ef4444" />
          <rect x="16" y="26" width="4" height="2" fill="#b91c1c" />
        </>
      )}

      {normRole === "PRODUCT_MANAGER" && (
        <>
          {/* Mint collar */}
          <rect x="15" y="18" width="6" height="2" fill="#6ee7b7" />
          {/* Clipboard */}
          <rect x="23" y="21" width="6" height="8" fill="#d97706" />
          <rect x="24" y="22" width="4" height="6" fill="#ffffff" />
        </>
      )}

      {normRole === "ENGINEER" && (
        <>
          {/* Zipper */}
          <rect x="17" y="19" width="2" height="7" fill="#52525b" />
          {/* Acid chartreuse tech emblem */}
          <rect x="14" y="22" width="2" height="2" fill="#d2f832" />
        </>
      )}

      {normRole === "REVIEWER" && (
        <>
          {/* Lavender scarf */}
          <rect x="14" y="18" width="8" height="4" fill="#c084fc" />
          <rect x="17" y="22" width="3" height="5" fill="#a855f7" />
        </>
      )}

      {/* Arms & Hands */}
      {isWorking ? (
        <>
          <rect x="8" y="19" width="4" height="6" fill={shirtColor} />
          <rect x="24" y="19" width="4" height="6" fill={shirtColor} />
          <rect x="9" y="24" width="4" height="3" fill={skinColor} />
          <rect x="23" y="24" width="4" height="3" fill={skinColor} />
          {/* Keystroke light */}
          <rect x="14" y="26" width="2" height="1" fill={normRole === "ENGINEER" ? "#d2f832" : "#38bdf8"} />
          <rect x="20" y="26" width="2" height="1" fill={normRole === "ENGINEER" ? "#d2f832" : "#38bdf8"} />
        </>
      ) : (
        <>
          <rect x="8" y="19" width="3" height="9" fill={shirtColor} />
          <rect x="25" y="19" width="3" height="9" fill={shirtColor} />
          <rect x="8" y="27" width="3" height="2" fill={skinColor} />
          <rect x="25" y="27" width="3" height="2" fill={skinColor} />
        </>
      )}

      {/* Head / Face */}
      <rect x="12" y="9" width="12" height="10" fill={skinColor} />

      {/* Hair Base */}
      <rect x="11" y="5" width="14" height="6" fill={hairColor} />
      <rect x="10" y="8" width="3" height="7" fill={hairColor} />
      <rect x="23" y="8" width="3" height="7" fill={hairColor} />

      {/* Specific Hairstyles & Eyewear */}
      {normRole === "MANAGER" && (
        <rect x="13" y="4" width="10" height="3" fill={hairColor} />
      )}

      {normRole === "PRODUCT_MANAGER" && (
        <>
          <rect x="10" y="6" width="16" height="4" fill={hairColor} />
          {/* Tortoise spectacles */}
          <rect x="13" y="12" width="4" height="2" fill="#1e293b" />
          <rect x="19" y="12" width="4" height="2" fill="#1e293b" />
          <rect x="17" y="13" width="2" height="1" fill="#1e293b" />
        </>
      )}

      {normRole === "ENGINEER" && (
        <>
          <rect x="12" y="4" width="12" height="3" fill={hairColor} />
          {/* Studio Headphones */}
          <rect x="9" y="9" width="3" height="7" fill="#2563eb" />
          <rect x="24" y="9" width="3" height="7" fill="#2563eb" />
          <rect x="11" y="4" width="14" height="2" fill="#1d4ed8" />
        </>
      )}

      {normRole === "REVIEWER" && (
        <>
          {/* Bun */}
          <rect x="15" y="2" width="6" height="4" fill={hairColor} />
          {/* Gold circular glasses */}
          <rect x="13" y="12" width="4" height="2" fill="#ca8a04" />
          <rect x="19" y="12" width="4" height="2" fill="#ca8a04" />
          <rect x="17" y="13" width="2" height="1" fill="#ca8a04" />
        </>
      )}

      {/* Eyes */}
      <rect x="14" y="12" width="2" height="2" fill="#0f172a" />
      <rect x="20" y="12" width="2" height="2" fill="#0f172a" />
    </svg>
  );
};
