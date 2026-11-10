import { Assets, Rectangle, Texture } from "pixi.js";
import peopleUrl from "../assets/office-people.png";
import type { AgentRole } from "../types";

/**
 * Procedural Pixel-Art Sprite Generator for Daftar Live.
 * Produces cozy, handcrafted 16-bit / 32-bit pixel art textures directly onto HTMLCanvas.
 * Ensures zero external asset network dependencies, 100% original licensed IP, and crisp nearest-neighbor rendering.
 */
export class SpriteGenerator {
  private static people: Map<string, Texture> = new Map();
  static async loadPeople(): Promise<void> {
    if (this.people.size === 4) return;
    const atlas = await Assets.load<Texture>(peopleUrl);
    atlas.source.scaleMode = "linear";
    ["MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"].forEach((role, index) => {
      this.people.set(role, new Texture({ source: atlas.source,
        frame: new Rectangle(index * atlas.width / 4, 0, atlas.width / 4, Math.round(atlas.height * 0.57)) }));
    });
  }
  private static textureCache: Map<string, Texture> = new Map();

  private static createCanvas(width: number, height: number): {
    canvas: HTMLCanvasElement;
    ctx: CanvasRenderingContext2D;
  } {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (ctx) {
      ctx.imageSmoothingEnabled = false;
    }
    return { canvas, ctx: (ctx || {}) as CanvasRenderingContext2D };
  }

  /**
   * Character frame generator.
   * Distinct silhouettes, haircuts, clothing, and desk interactions.
   * Frame 0: Idle-1
   * Frame 1: Idle-2 (breath bob)
   * Frame 2: Working-1 (typing / drafting)
   * Frame 3: Working-2 (alternate typing + monitor glow spark)
   * Frame 4: Waiting (thoughtful pose in lounge)
   * Frame 5: Error / Alert
   * Frame 6: Walk-1 (left stride forward, right arm forward)
   * Frame 7: Walk-2 (right stride forward, left arm forward)
   */
  static getAgentTexture(role: AgentRole, frameIndex: number = 0): Texture {
    const person = this.people.get(role);
    if (person) return person;
    const cacheKey = `agent_${role}_${frameIndex}`;
    if (this.textureCache.has(cacheKey)) {
      return this.textureCache.get(cacheKey)!;
    }

    const width = 36;
    const height = 44;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Role-specific palettes
    let hairColor = "#3d2314";
    let skinColor = "#fcd34d";
    let shirtColor = "#1e3a8a"; // Manager navy blazer
    let secondaryColor = "#fbbf24"; // Tie / accent
    let pantsColor = "#111827";

    if (role === "PRODUCT_MANAGER") {
      hairColor = "#26150b";
      skinColor = "#fed7aa";
      shirtColor = "#15803d"; // Forest green cozy sweater
      secondaryColor = "#bbf7d0"; // Mint collar peek
      pantsColor = "#334155";
    } else if (role === "ENGINEER") {
      hairColor = "#18181b";
      skinColor = "#fef08a";
      shirtColor = "#18181b"; // Deep charcoal hoodie
      secondaryColor = "#d2f832"; // Acid chartreuse cord / logo
      pantsColor = "#0f172a";
    } else if (role === "REVIEWER") {
      hairColor = "#581c87";
      skinColor = "#ffedd5";
      shirtColor = "#6b21a8"; // Chic plum cardigan
      secondaryColor = "#e9d5ff"; // Lavender scarf
      pantsColor = "#1e1b4b";
    }

    const isWalking = frameIndex === 6 || frameIndex === 7;
    const bob = frameIndex === 1 || isWalking ? 1 : 0;
    const isWorking = frameIndex === 2 || frameIndex === 3;
    const isWaiting = frameIndex === 4;
    const isError = frameIndex === 5;

    // Drop shadow under character
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.beginPath();
    ctx.ellipse(18, 40, 12, 4, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shoes & Pants / Legs
    ctx.fillStyle = pantsColor;
    if (isWalking) {
      if (frameIndex === 6) {
        // Left stride forward, right back
        ctx.fillRect(11, 28 + bob, 4, 10);
        ctx.fillRect(21, 27 + bob, 4, 9);
        ctx.fillStyle = "#09090b";
        ctx.fillRect(10, 37 + bob, 5, 4);
        ctx.fillRect(22, 35 + bob, 5, 4);
      } else {
        // Right stride forward, left back
        ctx.fillRect(13, 27 + bob, 4, 9);
        ctx.fillRect(19, 28 + bob, 4, 10);
        ctx.fillStyle = "#09090b";
        ctx.fillRect(12, 35 + bob, 5, 4);
        ctx.fillRect(20, 37 + bob, 5, 4);
      }
    } else {
      ctx.fillRect(13, 28 + bob, 4, 11);
      ctx.fillRect(19, 28 + bob, 4, 11);
      ctx.fillStyle = "#09090b";
      ctx.fillRect(12, 38 + bob, 5, 4);
      ctx.fillRect(19, 38 + bob, 5, 4);
    }

    // Torso / Jacket
    ctx.fillStyle = shirtColor;
    ctx.fillRect(11, 18 + bob, 14, 12);

    // Secondary Accent (Tie / Scarf / Collar)
    ctx.fillStyle = secondaryColor;
    if (role === "MANAGER") {
      ctx.fillRect(17, 19 + bob, 2, 8); // Gold tie
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(15, 18 + bob, 2, 3); // White collar left
      ctx.fillRect(19, 18 + bob, 2, 3); // White collar right
    } else if (role === "PRODUCT_MANAGER") {
      ctx.fillRect(15, 18 + bob, 6, 2); // Mint collar
      // Clipboard in hand
      ctx.fillStyle = "#d97706";
      ctx.fillRect(23, 22 + bob, 6, 8);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(24, 23 + bob, 4, 6);
    } else if (role === "ENGINEER") {
      ctx.fillRect(17, 19 + bob, 2, 6); // Hoodie zipper
      ctx.fillStyle = "#d2f832";
      ctx.fillRect(15, 23 + bob, 2, 1); // Acid chartreuse emblem
    } else if (role === "REVIEWER") {
      ctx.fillRect(14, 19 + bob, 8, 4); // Lavender scarf
      ctx.fillRect(17, 23 + bob, 2, 4); // Scarf tail
    }

    // Arms & Hands
    ctx.fillStyle = shirtColor;
    if (isWorking) {
      const typeBob = frameIndex === 3 ? 1 : 0;
      ctx.fillRect(8, 19 + bob, 4, 6);
      ctx.fillRect(24, 19 + bob, 4, 6);

      // Hands reaching forward to type
      ctx.fillStyle = skinColor;
      ctx.fillRect(9, 24 + bob + typeBob, 4, 3);
      ctx.fillRect(23, 24 + bob - typeBob, 4, 3);

      // Keystroke illumination sparks
      ctx.fillStyle = role === "ENGINEER" ? "#d2f832" : "#38bdf8";
      ctx.fillRect(14, 26 + bob, 2, 1);
      ctx.fillRect(20, 26 + bob, 2, 1);
    } else if (isWaiting) {
      // Thoughtful hands folded
      ctx.fillRect(9, 19 + bob, 4, 7);
      ctx.fillRect(23, 19 + bob, 4, 7);
      ctx.fillStyle = skinColor;
      ctx.fillRect(14, 25 + bob, 8, 3);
    } else if (isWalking) {
      if (frameIndex === 6) {
        // Left arm back, right arm forward
        ctx.fillRect(7, 18 + bob, 3, 8);
        ctx.fillRect(26, 20 + bob, 3, 8);
        ctx.fillStyle = skinColor;
        ctx.fillRect(7, 25 + bob, 3, 2);
        ctx.fillRect(26, 27 + bob, 3, 2);
      } else {
        // Right arm back, left arm forward
        ctx.fillRect(7, 20 + bob, 3, 8);
        ctx.fillRect(26, 18 + bob, 3, 8);
        ctx.fillStyle = skinColor;
        ctx.fillRect(7, 27 + bob, 3, 2);
        ctx.fillRect(26, 25 + bob, 3, 2);
      }
    } else {
      // Natural resting arms
      ctx.fillRect(8, 19 + bob, 3, 9);
      ctx.fillRect(25, 19 + bob, 3, 9);
      ctx.fillStyle = skinColor;
      ctx.fillRect(8, 27 + bob, 3, 2);
      ctx.fillRect(25, 27 + bob, 3, 2);
    }

    // Head / Face
    ctx.fillStyle = skinColor;
    ctx.fillRect(12, 9 + bob, 12, 10);

    // Hair
    ctx.fillStyle = hairColor;
    ctx.fillRect(11, 5 + bob, 14, 6);
    ctx.fillRect(10, 8 + bob, 3, 7);
    ctx.fillRect(23, 8 + bob, 3, 7);

    // Distinct character hairstyles & accessories
    if (role === "MANAGER") {
      // Polished side-part
      ctx.fillRect(13, 4 + bob, 10, 3);
    } else if (role === "PRODUCT_MANAGER") {
      // Wavy bob with tortoise glasses
      ctx.fillRect(10, 6 + bob, 16, 4);
      ctx.fillStyle = "#1e293b"; // Glasses frames
      ctx.fillRect(13, 12 + bob, 4, 2);
      ctx.fillRect(19, 12 + bob, 4, 2);
      ctx.fillRect(17, 13 + bob, 2, 1);
    } else if (role === "ENGINEER") {
      // Messy tufts + over-ear studio headphones
      ctx.fillRect(12, 4 + bob, 12, 3);
      ctx.fillStyle = "#2563eb"; // Blue studio headphones
      ctx.fillRect(9, 9 + bob, 3, 7);
      ctx.fillRect(24, 9 + bob, 3, 7);
      ctx.fillRect(11, 4 + bob, 14, 2); // Headband
    } else if (role === "REVIEWER") {
      // Chic bun hairstyle & circular glasses
      ctx.fillRect(15, 2 + bob, 6, 4); // Hair bun
      ctx.fillStyle = "#ca8a04"; // Gold spectacles
      ctx.fillRect(13, 12 + bob, 4, 2);
      ctx.fillRect(19, 12 + bob, 4, 2);
      ctx.fillRect(17, 13 + bob, 2, 1);
    }

    // Eyes with subtle expression
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(14, 12 + bob, 2, 2);
    ctx.fillRect(20, 12 + bob, 2, 2);

    // Error Alert badge
    if (isError) {
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(26, 2 + bob, 4, 7);
      ctx.fillRect(26, 10 + bob, 4, 2);
    }

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(cacheKey, texture);
    return texture;
  }

  /**
   * Double-hung office window showing midnight sky and city skyline.
   */
  static getOfficeWindowTexture(): Texture {
    const key = "furniture_office_window";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 100;
    const height = 54;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Deep midnight sky
    ctx.fillStyle = "#090d1a";
    ctx.fillRect(4, 4, 92, 46);

    // Twinkling stars
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(14, 10, 2, 2);
    ctx.fillRect(38, 14, 1, 1);
    ctx.fillRect(72, 8, 2, 2);
    ctx.fillRect(84, 16, 1, 1);
    ctx.fillRect(22, 20, 1, 1);

    // Distant city skyline rooftops
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(8, 26, 18, 24);
    ctx.fillRect(24, 20, 20, 30);
    ctx.fillRect(42, 30, 16, 20);
    ctx.fillRect(56, 18, 22, 32);
    ctx.fillRect(76, 24, 18, 26);

    // Glowing warm building windows
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(12, 30, 2, 2);
    ctx.fillRect(16, 30, 2, 2);
    ctx.fillRect(28, 24, 2, 2);
    ctx.fillRect(34, 24, 2, 2);
    ctx.fillRect(28, 32, 2, 2);
    ctx.fillRect(62, 22, 2, 2);
    ctx.fillRect(68, 22, 2, 2);
    ctx.fillRect(62, 30, 2, 2);
    ctx.fillRect(80, 28, 2, 2);

    // Window frame (warm dark walnut)
    ctx.fillStyle = "#382316";
    ctx.fillRect(2, 2, 96, 4); // Top casing
    ctx.fillRect(2, 48, 96, 4); // Sill
    ctx.fillRect(2, 2, 4, 50); // Left jamb
    ctx.fillRect(94, 2, 4, 50); // Right jamb
    ctx.fillRect(48, 2, 4, 50); // Center vertical mullion
    ctx.fillRect(2, 25, 96, 3); // Center horizontal sash rail

    // Window glass highlights
    ctx.fillStyle = "rgba(255, 255, 255, 0.15)";
    ctx.fillRect(8, 8, 36, 2);
    ctx.fillRect(56, 8, 34, 2);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Ergonomic swivel office chair with pneumatic base.
   */
  static getSwivelChairTexture(): Texture {
    const key = "furniture_swivel_chair";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 28;
    const height = 30;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Drop shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.beginPath();
    ctx.ellipse(14, 26, 10, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // 5-star casters base
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(10, 23, 8, 4);
    ctx.fillRect(6, 25, 16, 2);

    // Seat cushion
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.roundRect(5, 14, 18, 10, 4);
    ctx.fill();

    // Mesh backrest
    ctx.fillStyle = "#1e293b";
    ctx.beginPath();
    ctx.roundRect(6, 4, 16, 12, 3);
    ctx.fill();

    // Lumbar spine support
    ctx.fillStyle = "#334155";
    ctx.fillRect(13, 6, 2, 10);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Executive walnut conference table with chairs, blueprints, laptop, and coffee.
   */
  static getPlanningTableTexture(): Texture {
    const key = "furniture_planning_table";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 180;
    const height = 86;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Drop shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.beginPath();
    ctx.roundRect(10, 16, 160, 66, 16);
    ctx.fill();

    // Tabletop - Warm polished walnut
    ctx.fillStyle = "#4a2e1b";
    ctx.beginPath();
    ctx.roundRect(12, 10, 156, 62, 14);
    ctx.fill();

    // Inlay wood bevel
    ctx.fillStyle = "#5c3a22";
    ctx.beginPath();
    ctx.roundRect(16, 14, 148, 54, 10);
    ctx.fill();

    // Center brass inlay runner
    ctx.fillStyle = "#d97706";
    ctx.fillRect(24, 39, 132, 3);

    // Architectural blueprints
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(40, 24, 36, 24);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(42, 26, 32, 2);
    ctx.fillRect(42, 31, 20, 2);
    ctx.fillRect(42, 36, 28, 2);
    ctx.fillRect(42, 41, 16, 2);

    // Open laptop
    ctx.fillStyle = "#475569";
    ctx.fillRect(94, 26, 20, 14);
    ctx.fillStyle = "#d2f832"; // Chartreuse screen glow
    ctx.fillRect(96, 28, 16, 10);

    // Coffee mugs
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(132, 26, 7, 7);
    ctx.fillStyle = "#78350f";
    ctx.fillRect(133, 27, 5, 5);

    ctx.fillStyle = "#ffffff";
    ctx.fillRect(28, 48, 7, 7);
    ctx.fillStyle = "#78350f";
    ctx.fillRect(29, 49, 5, 5);

    // Swivel office chairs (backrests visible around table)
    const chairColor = "#1e293b";
    // Top chairs
    ctx.fillStyle = chairColor;
    ctx.fillRect(48, 2, 20, 9);
    ctx.fillRect(108, 2, 20, 9);
    // Bottom chairs
    ctx.fillRect(48, 74, 20, 9);
    ctx.fillRect(108, 74, 20, 9);
    // End chairs
    ctx.fillRect(2, 32, 9, 20);
    ctx.fillRect(169, 32, 9, 20);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Whiteboard with system architecture boxes and stickies.
   */
  static getWhiteboardTexture(): Texture {
    const key = "furniture_whiteboard";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 120;
    const height = 64;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(8, 8, 104, 52);

    // Frame
    ctx.fillStyle = "#64748b";
    ctx.fillRect(6, 4, 108, 54);

    // White surface
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(10, 8, 100, 46);

    // Architecture diagram
    ctx.fillStyle = "#2563eb"; // Client box
    ctx.fillRect(16, 14, 20, 12);
    ctx.fillStyle = "#16a34a"; // Worker box
    ctx.fillRect(50, 14, 20, 12);
    ctx.fillStyle = "#d97706"; // DB box
    ctx.fillRect(84, 14, 20, 12);

    // Connecting arrows
    ctx.fillStyle = "#475569";
    ctx.fillRect(36, 19, 14, 2);
    ctx.fillRect(70, 19, 14, 2);

    // Sticky notes
    ctx.fillStyle = "#facc15";
    ctx.fillRect(16, 32, 10, 10);
    ctx.fillStyle = "#fb7185";
    ctx.fillRect(30, 32, 10, 10);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(44, 32, 10, 10);
    ctx.fillStyle = "#d2f832";
    ctx.fillRect(58, 32, 10, 10);

    // Pen tray & markers
    ctx.fillStyle = "#334155";
    ctx.fillRect(20, 53, 80, 4);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(26, 52, 8, 3);
    ctx.fillStyle = "#3b82f6";
    ctx.fillRect(38, 52, 8, 3);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Wall sign: "daftar." with warm ambient illumination.
   */
  static getOfficeSignTexture(): Texture {
    const key = "furniture_office_sign";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 110;
    const height = 40;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Dark wood backing board
    ctx.fillStyle = "#1e130c";
    ctx.fillRect(4, 4, 102, 32);
    ctx.fillStyle = "#382316";
    ctx.fillRect(6, 6, 98, 28);

    // Brass corner studs
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(8, 8, 3, 3);
    ctx.fillRect(99, 8, 3, 3);
    ctx.fillRect(8, 29, 3, 3);
    ctx.fillRect(99, 29, 3, 3);

    // "daftar." typography
    ctx.fillStyle = "#d2f832"; // Brand chartreuse neon
    ctx.font = "bold 16px 'Space Grotesk', 'Courier New', monospace";
    ctx.fillText("daftar.", 26, 26);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Framed wall poster: "GOOD IDEAS SHIP."
   */
  static getWallPosterTexture(): Texture {
    const key = "furniture_wall_poster";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 64;
    const height = 74;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Dark wood frame
    ctx.fillStyle = "#1c1917";
    ctx.fillRect(2, 2, 60, 70);

    // Cream poster paper
    ctx.fillStyle = "#f5efeb";
    ctx.fillRect(6, 6, 52, 62);

    // Bold typography blocks
    ctx.fillStyle = "#101114";
    ctx.font = "bold 8px 'Space Grotesk', sans-serif";
    ctx.fillText("GOOD", 12, 22);
    ctx.fillText("IDEAS", 12, 34);

    ctx.fillStyle = "#d2f832";
    ctx.fillRect(10, 40, 44, 16);
    ctx.fillStyle = "#101114";
    ctx.fillText("SHIP.", 12, 52);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Cozy Leather Sofa for the Approval Lounge.
   */
  static getLeatherSofaTexture(): Texture {
    const key = "furniture_leather_sofa";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 96;
    const height = 52;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.beginPath();
    ctx.roundRect(4, 12, 88, 38, 8);
    ctx.fill();

    // Sofa backrest - Cognac leather
    ctx.fillStyle = "#7c2d12";
    ctx.beginPath();
    ctx.roundRect(6, 6, 84, 22, 6);
    ctx.fill();

    // Sofa seat cushions
    ctx.fillStyle = "#9a3412";
    ctx.fillRect(8, 22, 26, 22);
    ctx.fillRect(35, 22, 26, 22);
    ctx.fillRect(62, 22, 26, 22);

    // Armrests
    ctx.fillStyle = "#6c280f";
    ctx.fillRect(4, 14, 8, 30);
    ctx.fillRect(84, 14, 8, 30);

    // Stitching & cushion detail
    ctx.fillStyle = "#431407";
    ctx.fillRect(34, 22, 1, 22);
    ctx.fillRect(61, 22, 1, 22);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Cozy patterned lounge rug.
   */
  static getPatternedRugTexture(): Texture {
    const key = "furniture_patterned_rug";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 140;
    const height = 90;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Deep terracotta border
    ctx.fillStyle = "#78350f";
    ctx.fillRect(4, 4, 132, 82);

    // Warm cream inner base
    ctx.fillStyle = "#fef3c7";
    ctx.fillRect(10, 10, 120, 70);

    // Geometric diamond / medallion pattern
    ctx.fillStyle = "#b45309";
    for (let x = 20; x < 120; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x + 12, 24);
      ctx.lineTo(x + 24, 45);
      ctx.lineTo(x + 12, 66);
      ctx.lineTo(x, 45);
      ctx.closePath();
      ctx.fill();
    }

    // Fringe threads on ends
    ctx.fillStyle = "#fffbeb";
    for (let y = 6; y < 84; y += 4) {
      ctx.fillRect(1, y, 3, 2);
      ctx.fillRect(136, y, 3, 2);
    }

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Low round coffee table with design books.
   */
  static getCoffeeTableTexture(): Texture {
    const key = "furniture_coffee_table";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 48;
    const height = 48;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.beginPath();
    ctx.ellipse(24, 26, 20, 12, 0, 0, Math.PI * 2);
    ctx.fill();

    // Tabletop
    ctx.fillStyle = "#5c3a21";
    ctx.beginPath();
    ctx.arc(24, 22, 18, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#784b2b";
    ctx.beginPath();
    ctx.arc(24, 22, 16, 0, Math.PI * 2);
    ctx.fill();

    // Design magazine
    ctx.fillStyle = "#d2f832";
    ctx.fillRect(16, 16, 12, 10);
    ctx.fillStyle = "#101114";
    ctx.fillRect(18, 18, 8, 2);

    // Ceramic cup
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(30, 22, 5, 5);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Adorable sleeping orange tabby cat curled up on rug.
   */
  static getSleepingCatTexture(): Texture {
    const key = "furniture_sleeping_cat";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 24;
    const height = 18;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Orange cat curled into a circle
    ctx.fillStyle = "#ea580c";
    ctx.beginPath();
    ctx.arc(12, 10, 8, 0, Math.PI * 2);
    ctx.fill();

    // White belly patch
    ctx.fillStyle = "#fff7ed";
    ctx.fillRect(10, 9, 6, 5);

    // Ears
    ctx.fillStyle = "#c2410c";
    ctx.fillRect(7, 4, 3, 3);
    ctx.fillRect(14, 4, 3, 3);

    // Tail curled around
    ctx.fillStyle = "#c2410c";
    ctx.fillRect(17, 12, 4, 3);
    ctx.fillRect(15, 14, 4, 2);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Tall brass floor lamp casting warm amber illumination.
   */
  static getFloorLampTexture(): Texture {
    const key = "furniture_floor_lamp";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 32;
    const height = 70;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Base
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(10, 62, 12, 4);

    // Pole
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(15, 14, 2, 48);

    // Shade
    ctx.fillStyle = "#fef08a";
    ctx.beginPath();
    ctx.moveTo(8, 22);
    ctx.lineTo(24, 22);
    ctx.lineTo(20, 10);
    ctx.lineTo(12, 10);
    ctx.closePath();
    ctx.fill();

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Engineering workstation with dual monitors, code diff, keyboard, and tower.
   */
  static getEngineerDeskTexture(): Texture {
    const key = "furniture_engineer_desk";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 110;
    const height = 56;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(6, 10, 98, 44);

    // Desk surface - Dark graphite with wood trim
    ctx.fillStyle = "#181a20";
    ctx.fillRect(6, 6, 98, 42);
    ctx.fillStyle = "#222630";
    ctx.fillRect(8, 8, 94, 38);

    // Left vertical code monitor
    ctx.fillStyle = "#09090b";
    ctx.fillRect(14, 12, 16, 28);
    ctx.fillStyle = "#38bdf8"; // Syntax lines
    ctx.fillRect(16, 14, 12, 2);
    ctx.fillRect(16, 18, 9, 2);
    ctx.fillRect(16, 22, 12, 2);
    ctx.fillRect(16, 26, 8, 2);
    ctx.fillRect(16, 30, 11, 2);
    ctx.fillRect(16, 34, 7, 2);

    // Center widescreen monitor
    ctx.fillStyle = "#09090b";
    ctx.fillRect(36, 12, 42, 22);
    ctx.fillStyle = "#10b981"; // Terminal prompt
    ctx.fillRect(39, 15, 5, 3);
    ctx.fillStyle = "#d2f832"; // Active code line
    ctx.fillRect(46, 16, 24, 2);
    ctx.fillRect(39, 21, 34, 2);
    ctx.fillRect(39, 26, 22, 2);

    // Mechanical keyboard with RGB underglow
    ctx.fillStyle = "#09090b";
    ctx.fillRect(40, 36, 30, 7);
    ctx.fillStyle = "#d2f832"; // Chartreuse keycaps
    ctx.fillRect(42, 38, 26, 4);

    // Mouse & pad
    ctx.fillStyle = "#09090b";
    ctx.fillRect(74, 36, 10, 8);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(77, 38, 4, 4);

    // Tower PC with glowing fans
    ctx.fillStyle = "#09090b";
    ctx.fillRect(84, 12, 16, 30);
    ctx.fillStyle = "#8b5cf6"; // Purple RGB fan
    ctx.fillRect(87, 16, 10, 8);
    ctx.fillStyle = "#d2f832"; // Front LED strip
    ctx.fillRect(91, 30, 2, 8);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Product Manager workstation with dual monitors, user story docs, and sticky pad.
   */
  static getPMDeskTexture(): Texture {
    const key = "furniture_pm_desk";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 96;
    const height = 52;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(4, 8, 88, 42);

    // Solid oak desk
    ctx.fillStyle = "#4a2e1b";
    ctx.fillRect(4, 4, 88, 40);
    ctx.fillStyle = "#633e24";
    ctx.fillRect(6, 6, 84, 36);

    // Dual monitors
    ctx.fillStyle = "#09090b";
    ctx.fillRect(16, 10, 28, 18);
    ctx.fillRect(48, 10, 28, 18);

    // Screen 1: Kanban board
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(18, 12, 7, 14);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(27, 12, 7, 10);
    ctx.fillStyle = "#10b981";
    ctx.fillRect(36, 12, 7, 12);

    // Screen 2: Spec doc
    ctx.fillStyle = "#f8fafc";
    ctx.fillRect(50, 12, 24, 14);
    ctx.fillStyle = "#64748b";
    ctx.fillRect(52, 14, 20, 2);
    ctx.fillRect(52, 18, 16, 2);
    ctx.fillRect(52, 22, 18, 2);

    // Yellow notepad
    ctx.fillStyle = "#fef08a";
    ctx.fillRect(24, 32, 16, 10);
    ctx.fillStyle = "#ca8a04";
    ctx.fillRect(24, 32, 16, 2);

    // Small desk succulent
    ctx.fillStyle = "#c2410c";
    ctx.fillRect(78, 30, 7, 7);
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(79, 27, 5, 4);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Reviewer station with code diff monitor (green/red lines) and review binders.
   */
  static getReviewerDeskTexture(): Texture {
    const key = "furniture_reviewer_desk";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 96;
    const height = 52;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(4, 8, 88, 42);

    // Charcoal desk
    ctx.fillStyle = "#1f222a";
    ctx.fillRect(4, 4, 88, 40);
    ctx.fillStyle = "#2a2e39";
    ctx.fillRect(6, 6, 84, 36);

    // Large code diff display
    ctx.fillStyle = "#09090b";
    ctx.fillRect(20, 8, 34, 26);

    // Red removed lines
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(23, 11, 28, 2);
    ctx.fillRect(23, 15, 20, 2);
    // Green added lines
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(23, 19, 28, 2);
    ctx.fillRect(23, 23, 24, 2);
    ctx.fillRect(23, 27, 18, 2);

    // Desk lamp
    ctx.fillStyle = "#eab308";
    ctx.fillRect(72, 10, 10, 7);
    ctx.fillStyle = "#713f12";
    ctx.fillRect(76, 17, 2, 9);

    // Review binder / checklist
    ctx.fillStyle = "#7c3aed";
    ctx.fillRect(64, 28, 14, 11);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(66, 30, 10, 7);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Tall wooden bookshelf filled with engineering books and binders.
   */
  static getBookshelfTexture(): Texture {
    const key = "furniture_bookshelf";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 44;
    const height = 72;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Dark oak frame
    ctx.fillStyle = "#3b2314";
    ctx.fillRect(2, 2, 40, 68);

    // Shelves with books
    const bookColors = ["#ef4444", "#3b82f6", "#10b981", "#f59e0b", "#8b5cf6", "#ec4899", "#d2f832"];
    for (let shelfY = 8; shelfY < 64; shelfY += 14) {
      ctx.fillStyle = "#5c3a21";
      ctx.fillRect(4, shelfY + 11, 36, 3); // Shelf board

      // Book spines
      let currentX = 6;
      for (let b = 0; b < 6 && currentX < 36; b++) {
        ctx.fillStyle = bookColors[(shelfY + b) % bookColors.length];
        const bWidth = 4 + (b % 3);
        ctx.fillRect(currentX, shelfY + 2, bWidth, 9);
        currentX += bWidth + 1;
      }
    }

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Breakroom espresso bar with machine, steam, and mugs.
   */
  static getEspressoBarTexture(): Texture {
    const key = "furniture_espresso_bar";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 64;
    const height = 48;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Counter shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.fillRect(4, 20, 56, 26);

    // Wooden bar counter
    ctx.fillStyle = "#452d1d";
    ctx.fillRect(4, 18, 56, 26);
    ctx.fillStyle = "#5c3d26";
    ctx.fillRect(6, 20, 52, 22);

    // Espresso machine
    ctx.fillStyle = "#94a3b8";
    ctx.fillRect(10, 6, 28, 18);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(12, 8, 24, 14);

    // Portafilters
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(16, 16, 5, 5);
    ctx.fillRect(25, 16, 5, 5);

    // Espresso cups
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(44, 16, 6, 6);
    ctx.fillRect(52, 16, 6, 6);
    ctx.fillStyle = "#78350f";
    ctx.fillRect(45, 17, 4, 4);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Water cooler with blue water bottle.
   */
  static getWaterCoolerTexture(): Texture {
    const key = "furniture_water_cooler";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 28;
    const height = 48;
    const { canvas, ctx } = this.createCanvas(width, height);

    ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
    ctx.beginPath();
    ctx.ellipse(14, 44, 9, 3, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(6, 20, 16, 24);
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(8, 22, 12, 20);

    // Spigots
    ctx.fillStyle = "#3b82f6";
    ctx.fillRect(9, 26, 3, 3);
    ctx.fillStyle = "#ef4444";
    ctx.fillRect(16, 26, 3, 3);

    // Blue water bottle
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(7, 4, 14, 16);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(9, 6, 4, 12);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Lush potted monstera plant in terracotta pot.
   */
  static getMonsteraTexture(): Texture {
    const key = "furniture_monstera";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 48;
    const height = 52;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.4)";
    ctx.beginPath();
    ctx.ellipse(24, 48, 14, 3.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Terracotta pot
    ctx.fillStyle = "#c2410c";
    ctx.beginPath();
    ctx.moveTo(15, 34);
    ctx.lineTo(33, 34);
    ctx.lineTo(30, 48);
    ctx.lineTo(18, 48);
    ctx.closePath();
    ctx.fill();

    // Lush deep green leaves
    ctx.fillStyle = "#15803d";
    ctx.beginPath();
    ctx.arc(16, 20, 10, 0, Math.PI * 2);
    ctx.arc(32, 18, 12, 0, Math.PI * 2);
    ctx.arc(24, 10, 11, 0, Math.PI * 2);
    ctx.fill();

    // Vibrant leaf highlights
    ctx.fillStyle = "#22c55e";
    ctx.fillRect(14, 16, 6, 6);
    ctx.fillRect(28, 14, 8, 8);
    ctx.fillRect(22, 6, 6, 6);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * 19-inch Server Rack with blinking status LEDs.
   */
  static getServerRackTexture(): Texture {
    const key = "furniture_server_rack";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 36;
    const height = 64;
    const { canvas, ctx } = this.createCanvas(width, height);

    ctx.fillStyle = "#09090b";
    ctx.fillRect(2, 2, 32, 60);

    for (let y = 6; y < 58; y += 8) {
      ctx.fillStyle = "#18181b";
      ctx.fillRect(5, y, 26, 6);

      ctx.fillStyle = y % 16 === 6 ? "#22c55e" : "#38bdf8";
      ctx.fillRect(8, y + 2, 2, 2);
      ctx.fillRect(12, y + 2, 2, 2);

      ctx.fillStyle = "#27272a";
      ctx.fillRect(18, y + 1, 10, 4);
    }

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Adorable sleeping dog curled on pet rug with bone (Reference 03).
   */
  static getSleepingDogTexture(): Texture {
    const key = "furniture_sleeping_dog";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 44;
    const height = 28;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Oval pet rug
    ctx.fillStyle = "#78350f";
    ctx.beginPath();
    ctx.ellipse(22, 16, 20, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Sleeping puppy body
    ctx.fillStyle = "#d97706";
    ctx.beginPath();
    ctx.ellipse(18, 14, 11, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // White chest & muzzle
    ctx.fillStyle = "#fffbeb";
    ctx.beginPath();
    ctx.ellipse(13, 12, 5, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Brown floppy ear
    ctx.fillStyle = "#92400e";
    ctx.beginPath();
    ctx.ellipse(15, 8, 4, 3, 0.4, 0, Math.PI * 2);
    ctx.fill();

    // Cute bone
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(30, 15, 8, 3);
    ctx.fillRect(29, 14, 3, 5);
    ctx.fillRect(36, 14, 3, 5);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }

  /**
   * Entryway doormat with "GOOD IDEAS DESERVE A WHOLE TEAM." (Reference 03).
   */
  static getDoormatTexture(): Texture {
    const key = "furniture_entry_doormat";
    if (this.textureCache.has(key)) return this.textureCache.get(key)!;

    const width = 110;
    const height = 44;
    const { canvas, ctx } = this.createCanvas(width, height);

    // Dark woven coir mat
    ctx.fillStyle = "#271c14";
    ctx.fillRect(2, 2, 106, 40);

    // Border
    ctx.strokeStyle = "#451a03";
    ctx.lineWidth = 2;
    ctx.strokeRect(3, 3, 104, 38);

    // Text in golden thread
    ctx.fillStyle = "#d4a373";
    ctx.font = "bold 7px 'Inter', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("GOOD IDEAS", 55, 16);
    ctx.fillText("DESERVE A", 55, 26);
    ctx.fillText("WHOLE TEAM.", 55, 36);

    const texture = Texture.from(canvas);
    texture.source.scaleMode = "nearest";
    this.textureCache.set(key, texture);
    return texture;
  }
}
