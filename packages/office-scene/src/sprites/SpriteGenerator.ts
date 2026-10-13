import { Texture } from "pixi.js";
import type { AgentRole } from "../types";

/**
 * Procedural Pixel-Art Sprite Generator.
 * Generates 100% original, crisp, pixel-perfect 16-bit/32-bit textures directly on HTMLCanvas.
 * Ensures zero external asset dependencies, zero missing asset 404s, and strict original IP compliance.
 */
export class SpriteGenerator {
  private static textureCache: Map<string, Texture> = new Map();

  /**
   * Helper to create an offscreen canvas with nearest-neighbor rendering
   */
  private static createCanvas(width: number, height: number): {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
    ctx.imageSmoothingEnabled = false;
    return { canvas, ctx };
  }

  /**
   * Character frame generator
   * Frame types: 0 = idle-1, 1 = idle-2, 2 = work-1, 3 = work-2, 4 = wait, 5 = error
   */
  static getAgentTexture(role: AgentRole, frameIndex: number = 0): Texture {
    const cacheKey = `agent_${role}_${frameIndex}`;
    if (this.textureCache.has(cacheKey)) {
      return this.textureCache.get(cacheKey)!;
    }

    const width = 28;
    const height = 36;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Color palettes per role
    let hairColor = "#1e293b";
    let skinColor = "#fcd34d";
    let jacketColor = "#1e3a8a"; // Manager navy
    let accentColor = "#fbbf24"; // Manager gold tie
    let pantsColor = "#0f172a";

    if (role === "PRODUCT_MANAGER") {
      hairColor = "#331800";
      skinColor = "#fed7aa";
      jacketColor = "#065f46"; // Emerald green sweater
      accentColor = "#a7f3d0"; // Mint collar
      pantsColor = "#1e293b";
    } else if (role === "ENGINEER") {
      hairColor = "#475569";
      skinColor = "#fde047";
      jacketColor = "#18181b"; // Charcoal hoodie
      accentColor = "#a3e635"; // Lime headphone cable / badge
      pantsColor = "#09090b";
    } else if (role === "REVIEWER") {
      hairColor = "#701a75";
      skinColor = "#ffedd5";
      jacketColor = "#581c87"; // Purple cardigan
      accentColor = "#e9d5ff"; // Lavender scarf
      pantsColor = "#1e1b4b";
    }

    const bobOffset = frameIndex === 1 ? 1 : 0;
    const isWorking = frameIndex === 2 || frameIndex === 3;
    const isWaiting = frameIndex === 4;
    const isError = frameIndex === 5;

    // Shadow on floor
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.beginPath();
    ctx.ellipse(14, 33, 9, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Legs / Pants
    ctx.fillStyle = pantsColor;
    ctx.fillRect(10, 24 + bobOffset, 3, 8);
    ctx.fillRect(15, 24 + bobOffset, 3, 8);

    // Shoes
    ctx.fillStyle = "#020617";
    ctx.fillRect(9, 31 + bobOffset, 4, 3);
    ctx.fillRect(15, 31 + bobOffset, 4, 3);

    // Body / Jacket
    ctx.fillStyle = jacketColor;
    ctx.fillRect(8, 14 + bobOffset, 12, 11);

    // Collar / Tie / Accessory
    ctx.fillStyle = accentColor;
    ctx.fillRect(13, 15 + bobOffset, 2, 6);

    // Arms / Hands
    ctx.fillStyle = jacketColor;
    if (isWorking) {
      // Hands forward typing
      const armBob = frameIndex === 3 ? 1 : 0;
      ctx.fillRect(6, 15 + bobOffset, 3, 6);
      ctx.fillRect(19, 15 + bobOffset, 3, 6);

      ctx.fillStyle = skinColor;
      ctx.fillRect(6, 21 + bobOffset + armBob, 3, 2);
      ctx.fillRect(19, 21 + bobOffset - armBob, 3, 2);

      // Typing sparks / keyboard interaction
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(8, 23 + bobOffset, 2, 1);
      ctx.fillRect(18, 23 + bobOffset, 2, 1);
    } else if (isWaiting) {
      // Hands folded in front
      ctx.fillRect(6, 15 + bobOffset, 3, 8);
      ctx.fillRect(19, 15 + bobOffset, 3, 8);
      ctx.fillStyle = skinColor;
      ctx.fillRect(12, 21 + bobOffset, 4, 3);
    } else {
      // Natural idle arms
      ctx.fillRect(5, 15 + bobOffset, 3, 8);
      ctx.fillRect(20, 15 + bobOffset, 3, 8);
      ctx.fillStyle = skinColor;
      ctx.fillRect(5, 23 + bobOffset, 3, 2);
      ctx.fillRect(20, 23 + bobOffset, 3, 2);
    }

    // Head / Face
    ctx.fillStyle = skinColor;
    ctx.fillRect(9, 5 + bobOffset, 10, 10);

    // Hair
    ctx.fillStyle = hairColor;
    ctx.fillRect(8, 2 + bobOffset, 12, 5);
    ctx.fillRect(7, 5 + bobOffset, 3, 6);
    ctx.fillRect(18, 5 + bobOffset, 3, 6);

    // Role-specific headgear
    if (role === "ENGINEER") {
      // Over-ear headphones
      ctx.fillStyle = "#3b82f6";
      ctx.fillRect(6, 6 + bobOffset, 3, 6);
      ctx.fillRect(19, 6 + bobOffset, 3, 6);
      ctx.fillRect(8, 2 + bobOffset, 12, 2); // Headband
    } else if (role === "PRODUCT_MANAGER" || role === "REVIEWER") {
      // Glasses
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(10, 8 + bobOffset, 3, 2);
      ctx.fillRect(15, 8 + bobOffset, 3, 2);
      ctx.fillRect(13, 9 + bobOffset, 2, 1);
    }

    // Eyes
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(11, 8 + bobOffset, 2, 2);
    ctx.fillRect(15, 8 + bobOffset, 2, 2);

    // Error indicator (exclamation / sweat drop)
    if (isError) {
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(21, 1 + bobOffset, 3, 6);
      ctx.fillRect(21, 8 + bobOffset, 3, 2);
    }

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(cacheKey, texture);
    return texture;
  }

  /**
   * Generates conference planning table texture
   */
  static getPlanningTableTexture(): Texture {
    const key = "furniture_planning_table";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 160;
    const height = 76;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Soft table drop shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.beginPath();
    ctx.roundRect(8, 14, 144, 60, 16);
    ctx.fill();

    // Tabletop - Polished executive walnut
    ctx.fillStyle = "#3b2314";
    ctx.beginPath();
    ctx.roundRect(10, 8, 140, 56, 12);
    ctx.fill();

    // Inner inlay border
    ctx.fillStyle = "#4a2e1b";
    ctx.beginPath();
    ctx.roundRect(14, 12, 132, 48, 8);
    ctx.fill();

    // Brass center accent strip
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(20, 34, 120, 3);

    // Rolled blueprints & architectural schematics on table
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(36, 20, 32, 22);
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(38, 22, 28, 1);
    ctx.fillRect(38, 26, 18, 1);
    ctx.fillRect(38, 30, 24, 1);

    // Coffee mug
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(116, 22, 6, 6);
    ctx.fillStyle = "#78350f";
    ctx.fillRect(117, 23, 4, 4);

    // Laptop in center-right
    ctx.fillStyle = "#64748b";
    ctx.fillRect(78, 22, 18, 12);
    ctx.fillStyle = "#a3e635"; // Lime screen glow
    ctx.fillRect(80, 24, 14, 8);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Generates whiteboard texture with architecture diagram
   */
  static getWhiteboardTexture(): Texture {
    const key = "furniture_whiteboard";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 100;
    const height = 56;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(6, 6, 88, 48);

    // Aluminium frame
    ctx.fillStyle = "#475569";
    ctx.fillRect(4, 2, 92, 48);

    // White surface
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(8, 6, 84, 40);

    // Architecture diagram (boxes and connectors)
    ctx.fillStyle = "#2563eb"; // Blue box
    ctx.fillRect(14, 12, 16, 10);

    ctx.fillStyle = "#059669"; // Green box
    ctx.fillRect(42, 12, 16, 10);

    ctx.fillStyle = "#d97706"; // Amber box
    ctx.fillRect(70, 12, 16, 10);

    // Connector arrows
    ctx.fillStyle = "#64748b";
    ctx.fillRect(30, 16, 12, 2);
    ctx.fillRect(58, 16, 12, 2);

    // Sticky notes
    ctx.fillStyle = "#facc15"; // Yellow sticky
    ctx.fillRect(14, 28, 8, 8);

    ctx.fillStyle = "#f43f5e"; // Pink sticky
    ctx.fillRect(26, 28, 8, 8);

    ctx.fillStyle = "#38bdf8"; // Cyan sticky
    ctx.fillRect(38, 28, 8, 8);

    // Pen tray at bottom
    ctx.fillStyle = "#334155";
    ctx.fillRect(16, 46, 68, 3);
    ctx.fillStyle = "#ef4444"; // Red marker
    ctx.fillRect(20, 45, 6, 2);
    ctx.fillStyle = "#2563eb"; // Blue marker
    ctx.fillRect(30, 45, 6, 2);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Generates developer / engineering workstation desk
   */
  static getEngineerDeskTexture(): Texture {
    const key = "furniture_engineer_desk";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 96;
    const height = 52;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(4, 8, 88, 42);

    // Dark graphite desk surface
    ctx.fillStyle = "#1e2430";
    ctx.fillRect(4, 4, 88, 40);
    ctx.fillStyle = "#2b3445";
    ctx.fillRect(6, 6, 84, 36);

    // Left vertical 4K monitor (code diff)
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(12, 10, 14, 26);
    ctx.fillStyle = "#38bdf8"; // Syntax lines
    ctx.fillRect(14, 12, 10, 2);
    ctx.fillRect(14, 16, 8, 2);
    ctx.fillRect(14, 20, 10, 2);
    ctx.fillRect(14, 24, 7, 2);
    ctx.fillRect(14, 28, 9, 2);

    // Center ultrawide monitor
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(32, 10, 36, 20);
    ctx.fillStyle = "#10b981"; // Terminal prompt
    ctx.fillRect(35, 13, 4, 3);
    ctx.fillStyle = "#64748b";
    ctx.fillRect(42, 14, 20, 2);
    ctx.fillRect(35, 18, 28, 2);
    ctx.fillRect(35, 22, 18, 2);

    // Mechanical keyboard with RGB underglow
    ctx.fillStyle = "#09090b";
    ctx.fillRect(36, 32, 26, 6);
    ctx.fillStyle = "#a3e635"; // Lime keycaps
    ctx.fillRect(38, 33, 22, 4);

    // Mouse pad & mouse
    ctx.fillStyle = "#09090b";
    ctx.fillRect(66, 32, 8, 7);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(69, 34, 3, 4);

    // Desktop Tower PC with glass side panel & LED
    ctx.fillStyle = "#09090b";
    ctx.fillRect(76, 12, 14, 26);
    ctx.fillStyle = "#8b5cf6"; // Purple RGB fan
    ctx.fillRect(78, 16, 10, 8);
    ctx.fillStyle = "#a3e635"; // Lime front LED
    ctx.fillRect(82, 28, 2, 8);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Generates Product Manager workstation desk
   */
  static getPMDeskTexture(): Texture {
    const key = "furniture_pm_desk";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 88;
    const height = 48;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(4, 6, 80, 40);

    // Oak desktop
    ctx.fillStyle = "#452d1d";
    ctx.fillRect(4, 4, 80, 38);
    ctx.fillStyle = "#5c3d26";
    ctx.fillRect(6, 6, 76, 34);

    // Dual slim monitors
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(16, 10, 26, 16);
    ctx.fillRect(46, 10, 26, 16);

    // Screen 1: Kanban board
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(18, 12, 6, 12);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(26, 12, 6, 8);
    ctx.fillStyle = "#10b981";
    ctx.fillRect(34, 12, 6, 10);

    // Screen 2: User story doc
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(48, 12, 22, 12);
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(50, 14, 18, 1);
    ctx.fillRect(50, 17, 14, 1);
    ctx.fillRect(50, 20, 16, 1);

    // Legal pad / notebook
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(20, 28, 14, 9);
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(20, 28, 14, 2);

    // Succulent plant in pot
    ctx.fillStyle = "#ea580c";
    ctx.fillRect(72, 26, 6, 6);
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(73, 24, 4, 3);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Generates Reviewer station desk
   */
  static getReviewerDeskTexture(): Texture {
    const key = "furniture_reviewer_desk";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 88;
    const height = 48;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(4, 6, 80, 40);

    // Desk surface
    ctx.fillStyle = "#262626";
    ctx.fillRect(4, 4, 80, 38);
    ctx.fillStyle = "#383838";
    ctx.fillRect(6, 6, 76, 34);

    // Massive vertical code diff monitor
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(20, 8, 30, 24);

    // Red/Green diff bars!
    ctx.fillStyle = "#ef4444"; // Removed line
    ctx.fillRect(23, 11, 24, 2);
    ctx.fillStyle = "#22c55e"; // Added lines
    ctx.fillRect(23, 15, 24, 2);
    ctx.fillRect(23, 19, 20, 2);
    ctx.fillRect(23, 23, 16, 2);

    // Desk lamp with warm glow
    ctx.fillStyle = "#eab308";
    ctx.fillRect(64, 10, 8, 6);
    ctx.fillStyle = "#713f12";
    ctx.fillRect(67, 16, 2, 8);

    // Checklist binder
    ctx.fillStyle = "#6366f1";
    ctx.fillRect(58, 26, 12, 10);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(60, 28, 8, 6);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Generates Approval Presentation Podium
   */
  static getApprovalPodiumTexture(): Texture {
    const key = "furniture_approval_podium";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 48;
    const height = 52;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.5)";
    ctx.beginPath();
    ctx.ellipse(24, 46, 18, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Dark polished wood stand
    ctx.fillStyle = "#2e1065"; // Regal deep indigo
    ctx.fillRect(16, 22, 16, 24);

    // Angled presentation desk top
    ctx.fillStyle = "#4c1d95";
    ctx.beginPath();
    ctx.moveTo(8, 22);
    ctx.lineTo(40, 22);
    ctx.lineTo(36, 12);
    ctx.lineTo(12, 12);
    ctx.closePath();
    ctx.fill();

    // Golden trim
    ctx.fillStyle = "#facc15";
    ctx.fillRect(8, 21, 32, 2);

    // Document with official seal
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(16, 13, 16, 8);
    ctx.fillStyle = "#eab308"; // Gold seal
    ctx.fillRect(22, 16, 4, 4);

    // Gooseneck microphone
    ctx.fillStyle = "#64748b";
    ctx.fillRect(12, 8, 2, 6);
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(11, 6, 4, 3);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Generates Approval Beacon (Floor Seal)
   */
  static getApprovalBeaconTexture(): Texture {
    const key = "furniture_approval_beacon";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const size = 96;
    const { canvas, ctx } = this.createCanvas(size, size);

    const center = size / 2;

    // Glowing outer ring
    const gradient = ctx.createRadialGradient(center, center, 10, center, center, 44);
    gradient.addColorStop(0, "rgba(250, 204, 21, 0.25)");
    gradient.addColorStop(0.7, "rgba(250, 204, 21, 0.12)");
    gradient.addColorStop(1, "rgba(250, 204, 21, 0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.arc(center, center, 44, 0, Math.PI * 2);
    ctx.fill();

    // Inner patterned floor ring
    ctx.strokeStyle = "#eab308";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(center, center, 32, 0, Math.PI * 2);
    ctx.stroke();

    // Dashed inner indicator
    ctx.strokeStyle = "#fef08a";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.arc(center, center, 24, 0, Math.PI * 2);
    ctx.stroke();

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Generates water cooler texture
   */
  static getWaterCoolerTexture(): Texture {
    const key = "furniture_water_cooler";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 28;
    const height = 48;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.beginPath();
    ctx.ellipse(14, 44, 10, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Cooler base
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(6, 20, 16, 24);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(8, 22, 12, 20);

    // Spigots (blue cold, red hot)
    ctx.fillStyle = "#3b82f6";
    ctx.fillRect(9, 26, 3, 3);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(16, 26, 3, 3);

    // Blue water bottle on top
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(7, 4, 14, 16);
    ctx.fillStyle = "#38bdf8"; // Highlight
    ctx.fillRect(9, 6, 4, 12);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Generates espresso machine texture
   */
  static getEspressoMachineTexture(): Texture {
    const key = "furniture_espresso_machine";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 36;
    const height = 36;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(4, 28, 28, 6);

    // Stainless steel body
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(4, 8, 28, 22);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(6, 10, 24, 18);

    // Dual portafilters
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(10, 20, 6, 6);
    ctx.fillRect(20, 20, 6, 6);

    // Cups on warming rack
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(8, 4, 5, 4);
    ctx.fillRect(16, 4, 5, 4);
    ctx.fillRect(24, 4, 5, 4);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Generates potted Monstera plant
   */
  static getMonsteraTexture(): Texture {
    const key = "furniture_monstera";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 44;
    const height = 48;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.beginPath();
    ctx.ellipse(22, 44, 12, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Terracotta pot
    ctx.fillStyle = "#c2410c";
    ctx.beginPath();
    ctx.moveTo(14, 30);
    ctx.lineTo(30, 30);
    ctx.lineTo(27, 44);
    ctx.lineTo(17, 44);
    ctx.closePath();
    ctx.fill();

    // Lush split leaves
    ctx.fillStyle = "#15803d";
    ctx.beginPath();
    ctx.arc(14, 18, 9, 0, Math.PI * 2);
    ctx.arc(30, 16, 11, 0, Math.PI * 2);
    ctx.arc(22, 10, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#22c55e"; // Lighter leaf highlights
    ctx.fillRect(12, 14, 6, 6);
    ctx.fillRect(26, 12, 8, 7);
    ctx.fillRect(20, 6, 6, 6);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Generates 19-inch Server Rack
   */
  static getServerRackTexture(): Texture {
    const key = "furniture_server_rack";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 36;
    const height = 64;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Rack frame
    ctx.fillStyle = "#09090b";
    ctx.fillRect(2, 2, 32, 60);

    // Server units (1U / 2U slots)
    for (let y = 6; y < 58; y += 8) {
      ctx.fillStyle = "#18181b";
      ctx.fillRect(5, y, 26, 6);

      // Blinking LEDs
      ctx.fillStyle = y % 16 === 6 ? "#22c55e" : "#38bdf8";
      ctx.fillRect(8, y + 2, 2, 2);
      ctx.fillRect(12, y + 2, 2, 2);

      // Drive bays
      ctx.fillStyle = "#27272a";
      ctx.fillRect(18, y + 1, 10, 4);
    }

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }
}
