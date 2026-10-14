import {
  Application,
  Container,
  Graphics,
  ImageSource,
  Rectangle,
  Sprite,
  Text,
  TextStyle,
  Texture,
  TextureSource,
} from "pixi.js";
import roomArtUrl from "./assets/office_room_pixel_art.png";
import { SpriteGenerator } from "./sprites/SpriteGenerator";
import type { AgentVisualStateMap } from "./types";

export interface OfficeSceneOptions {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  reducedMotion?: boolean;
  onSelectAgent?: (agentId: string) => void;
}

export class OfficeScene {
  private app: Application | null = null;
  private canvas: HTMLCanvasElement;
  private width: number;
  private height: number;
  private reducedMotion: boolean = false;
  private onSelectAgent?: (agentId: string) => void;

  // Scene Dimensions matching Reference 03 (861 x 605)
  private readonly sceneWidth: number = 861;
  private readonly sceneHeight: number = 605;

  // Scene Graph Containers
  private worldContainer: Container = new Container();
  private floorLayer: Container = new Container();
  private interactiveLayer: Container = new Container();
  private characterLayer: Container = new Container();
  private lightingLayer: Container = new Container();
  private overlayLayer: Container = new Container();

  // Central Table Approval Bubble Container
  private tableApprovalBubble: Container = new Container();
  private tableApprovalBg: Graphics = new Graphics();
  private tableApprovalHeader: Text;
  private tableApprovalSub: Text;

  // Internal state
  private agentSprites: Map<
    string,
    {
      container: Container;
      sprite: Sprite;
      selectionRing: Graphics;
      pillContainer: Container;
      pillBg: Graphics;
      pillDot: Graphics;
      pillText: Text;
      bubbleContainer: Container;
      bubbleBg: Graphics;
      bubbleText: Text;
    }
  > = new Map();

  private selectedAgentId: string | null = null;
  private latestAgents: AgentVisualStateMap | null = null;
  private isApprovalPending: boolean = false;

  // Neon light glow elements
  private neonDaftarGlow: Graphics = new Graphics();
  private neonMakeIdeasGlow: Graphics = new Graphics();

  // Animation tickers
  private animTick: number = 0;
  private isDestroyed: boolean = false;

  // Camera Pan & Zoom state
  private isDragging: boolean = false;
  private dragStart: { x: number; y: number } = { x: 0, y: 0 };
  private cameraOffset: { x: number; y: number } = { x: 0, y: 0 };
  private cameraScale: number = 1.0;

  constructor(options: OfficeSceneOptions) {
    this.canvas = options.canvas;
    this.width = options.width;
    this.height = options.height;
    this.reducedMotion = options.reducedMotion ?? false;
    this.onSelectAgent = options.onSelectAgent;

    // Configure nearest-neighbor pixel scaling default
    try {
      TextureSource.defaultOptions.scaleMode = "nearest";
    } catch {
      // Ignore if PixiJS environment not fully loaded
    }

    // Initialize texts for central table approval banner
    this.tableApprovalHeader = new Text({
      text: "Plan proposed • Waiting for approval",
      style: new TextStyle({
        fontFamily: "Inter, -apple-system, sans-serif",
        fontSize: 10,
        fontWeight: "700",
        fill: 0xfef08a,
      }),
    });

    this.tableApprovalSub = new Text({
      text: "Waiting for human sign-off",
      style: new TextStyle({
        fontFamily: "Inter, -apple-system, sans-serif",
        fontSize: 11,
        fontWeight: "800",
        fill: 0xffffff,
      }),
    });
  }

  async init(): Promise<void> {
    this.app = new Application();
    await this.app.init({
      canvas: this.canvas,
      width: this.width,
      height: this.height,
      backgroundColor: 0x090a0f, // Deep rich graphite background
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
      roundPixels: true,
      preference: "webgl",
    });

    if (this.isDestroyed) return;

    // Build Scene Graph Hierarchy
    this.app.stage.addChild(this.worldContainer);
    this.worldContainer.addChild(this.floorLayer);
    this.worldContainer.addChild(this.interactiveLayer);
    this.characterLayer.sortableChildren = true;
    this.worldContainer.addChild(this.characterLayer);
    this.worldContainer.addChild(this.lightingLayer);
    this.worldContainer.addChild(this.overlayLayer);

    // Initial world center
    this.centerCamera();

    // Render architectural pixel room environment
    this.buildPixelArtOfficeEnvironment();

    // Setup Central Table Approval Bubble
    this.setupTableApprovalBubble();

    // Setup Ambient Lighting & Glowing Neon Signs
    this.setupAmbientLighting();

    // Setup Interaction Listeners
    this.setupInteractions();

    // Start render ticker
    this.app.ticker.add(this.update, this);
  }

  private buildPixelArtOfficeEnvironment(): void {
    try {
      const img = new Image();
      img.crossOrigin = "anonymous";
      img.src = roomArtUrl;

      const attachSprite = () => {
        try {
          const source = new ImageSource({ resource: img });
          source.scaleMode = "nearest";
          const texture = new Texture({ source });
          const roomSprite = new Sprite(texture);
          roomSprite.width = this.sceneWidth;
          roomSprite.height = this.sceneHeight;
          roomSprite.position.set(0, 0);
          this.floorLayer.removeChildren();
          this.floorLayer.addChild(roomSprite);
        } catch (err) {
          console.warn("Could not create room sprite from loaded image:", err);
        }
      };

      if (img.complete && img.naturalWidth > 0) {
        attachSprite();
      } else {
        img.onload = () => attachSprite();
        img.onerror = (e) => {
          console.warn("Could not load office room image asset:", e);
        };
        // Render fallback immediately so the floor is warm while image decodes
        this.buildFallbackEnvironment();
      }
    } catch (err) {
      console.warn("Could not initialize office room texture:", err);
      this.buildFallbackEnvironment();
    }
  }

  private buildFallbackEnvironment(): void {
    const g = new Graphics();
    // Warm timber floor
    g.rect(0, 0, this.sceneWidth, this.sceneHeight);
    g.fill({ color: 0x785135 });
    // Central rug
    g.rect(260, 160, 340, 240);
    g.fill({ color: 0x6d2323 });
    // Table
    g.roundRect(310, 200, 240, 150, 8);
    g.fill({ color: 0x4a2a16 });
    this.floorLayer.addChild(g);
  }

  private setupTableApprovalBubble(): void {
    this.tableApprovalBubble.position.set(495, 305);
    this.tableApprovalBubble.visible = false;
    this.tableApprovalBubble.eventMode = "none";

    // Header text
    this.tableApprovalHeader.anchor.set(0.5, 0.5);
    this.tableApprovalHeader.position.set(0, -9);

    // Subtitle text
    this.tableApprovalSub.anchor.set(0.5, 0.5);
    this.tableApprovalSub.position.set(0, 7);

    this.tableApprovalBubble.addChild(this.tableApprovalBg);
    this.tableApprovalBubble.addChild(this.tableApprovalHeader);
    this.tableApprovalBubble.addChild(this.tableApprovalSub);

    this.overlayLayer.addChild(this.tableApprovalBubble);
  }

  private updateTableApprovalBubble(): void {
    if (!this.isApprovalPending) {
      this.tableApprovalBubble.visible = false;
      return;
    }

    this.tableApprovalBubble.visible = true;

    // Pulse animation
    const pulseAlpha = 0.9 + 0.1 * Math.sin(this.animTick * 0.08);

    const padX = 22;
    const totalW = Math.max(this.tableApprovalHeader.width, this.tableApprovalSub.width) + padX * 2;
    const totalH = 40;

    this.tableApprovalBg.clear();
    // Dark amber pill background
    this.tableApprovalBg.roundRect(-totalW / 2, -totalH / 2, totalW, totalH, 8);
    this.tableApprovalBg.fill({ color: 0x2e1a05, alpha: 0.95 });
    this.tableApprovalBg.stroke({ width: 2, color: 0xf59e0b, alpha: pulseAlpha });
  }

  private setupAmbientLighting(): void {
    // Neon "daftar." sign glow at x: 472, y: 70
    this.neonDaftarGlow.circle(472, 70, 48);
    this.neonDaftarGlow.fill({ color: 0xd2f832, alpha: 0.12 });
    this.lightingLayer.addChild(this.neonDaftarGlow);

    // Neon "MAKE IDEAS REAL." glow at x: 780, y: 245
    this.neonMakeIdeasGlow.circle(780, 245, 38);
    this.neonMakeIdeasGlow.fill({ color: 0xf97316, alpha: 0.12 });
    this.lightingLayer.addChild(this.neonMakeIdeasGlow);
  }

  private centerCamera(): void {
    const padding = 16;
    const scaleX = (this.width - padding * 2) / this.sceneWidth;
    const scaleY = (this.height - padding * 2) / this.sceneHeight;
    this.cameraScale = Math.max(0.75, Math.min(scaleX, scaleY, 1.35));
    this.cameraOffset.x = (this.width - this.sceneWidth * this.cameraScale) / 2;
    this.cameraOffset.y = (this.height - this.sceneHeight * this.cameraScale) / 2;
    this.applyCameraTransform();
  }

  private applyCameraTransform(): void {
    this.worldContainer.position.set(this.cameraOffset.x, this.cameraOffset.y);
    this.worldContainer.scale.set(this.cameraScale);
  }

  public resetCamera(): void {
    this.centerCamera();
  }

  public focusOnAgent(agentId: string, agents: AgentVisualStateMap): void {
    const agent = agents[agentId];
    if (!agent) return;
    this.cameraScale = 1.35;
    this.cameraOffset.x = this.width / 2 - agent.currentPosition.x * this.cameraScale;
    this.cameraOffset.y = this.height / 2 - agent.currentPosition.y * this.cameraScale;
    this.applyCameraTransform();
  }

  private setupInteractions(): void {
    const onMouseDown = (e: MouseEvent) => {
      if (e.button === 0) {
        this.isDragging = true;
        this.dragStart = { x: e.clientX - this.cameraOffset.x, y: e.clientY - this.cameraOffset.y };
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (this.isDragging) {
        this.cameraOffset.x = e.clientX - this.dragStart.x;
        this.cameraOffset.y = e.clientY - this.dragStart.y;
        this.applyCameraTransform();
      }
    };

    const onMouseUp = () => {
      this.isDragging = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      const newScale = Math.min(Math.max(this.cameraScale * zoomFactor, 0.7), 2.2);

      const mouseX = e.clientX - this.canvas.getBoundingClientRect().left;
      const mouseY = e.clientY - this.canvas.getBoundingClientRect().top;

      this.cameraOffset.x = mouseX - (mouseX - this.cameraOffset.x) * (newScale / this.cameraScale);
      this.cameraOffset.y = mouseY - (mouseY - this.cameraOffset.y) * (newScale / this.cameraScale);
      this.cameraScale = newScale;

      this.applyCameraTransform();
    };

    this.canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    this.canvas.addEventListener("wheel", onWheel, { passive: false });
  }

  public updateAgents(
    agents: AgentVisualStateMap,
    selectedAgentId?: string | null,
    isApprovalPending?: boolean
  ): void {
    this.latestAgents = agents;
    this.selectedAgentId = selectedAgentId ?? null;
    this.isApprovalPending = isApprovalPending ?? false;
    this.renderAgentFrame();
  }

  private renderAgentFrame(): void {
    const agents = this.latestAgents || {};

    for (const [agentId, state] of Object.entries(agents)) {
      let spriteData = this.agentSprites.get(agentId);

      if (!spriteData) {
        const container = new Container();
        container.eventMode = "static";
        container.hitArea = new Rectangle(-24, -48, 48, 56);

        container.on("pointerdown", (e) => {
          e.stopPropagation();
          if (this.onSelectAgent) {
            this.onSelectAgent(agentId);
          }
        });

        // Selection highlight ring
        const selectionRing = new Graphics();
        container.addChild(selectionRing);

        // Character Sprite (crisp interactive pixel sprite scaled to scene)
        const texture = SpriteGenerator.getAgentTexture(state.role, 0);
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5, 0.85);
        sprite.scale.set(1.2);
        sprite.visible = true;
        container.addChild(sprite);

        // Status Pill Container (Reference 03)
        const pillContainer = new Container();
        const pillBg = new Graphics();
        const pillDot = new Graphics();
        pillDot.circle(0, 0, 3);
        pillDot.fill({ color: 0x22c55e });

        const pillText = new Text({
          text: state.displayName,
          style: new TextStyle({
            fontFamily: "Inter, -apple-system, sans-serif",
            fontSize: 9.5,
            fontWeight: "700",
            fill: 0xffffff,
          }),
        });
        pillText.anchor.set(0, 0.5);

        pillContainer.addChild(pillBg);
        pillContainer.addChild(pillDot);
        pillContainer.addChild(pillText);
        container.addChild(pillContainer);

        // Dynamic Speech / Action Bubble Container
        const bubbleContainer = new Container();
        const bubbleBg = new Graphics();
        const bubbleText = new Text({
          text: "",
          style: new TextStyle({
            fontFamily: "Inter, -apple-system, sans-serif",
            fontSize: 10,
            fontWeight: "600",
            fill: 0xffffff,
          }),
        });
        bubbleContainer.addChild(bubbleBg);
        bubbleContainer.addChild(bubbleText);
        container.addChild(bubbleContainer);

        this.characterLayer.addChild(container);

        spriteData = {
          container,
          sprite,
          selectionRing,
          pillContainer,
          pillBg,
          pillDot,
          pillText,
          bubbleContainer,
          bubbleBg,
          bubbleText,
        };
        this.agentSprites.set(agentId, spriteData);
      }

      // Smooth Position Interpolation & Walking Detection
      const dx = state.targetPosition.x - state.currentPosition.x;
      const dy = state.targetPosition.y - state.currentPosition.y;
      const dist = Math.hypot(dx, dy);
      const isMoving = dist > 2;

      if (isMoving) {
        state.currentPosition.x += dx * 0.12;
        state.currentPosition.y += dy * 0.12;
      } else {
        state.currentPosition.x = state.targetPosition.x;
        state.currentPosition.y = state.targetPosition.y;
      }

      spriteData.container.position.set(
        Math.round(state.currentPosition.x),
        Math.round(state.currentPosition.y)
      );

      // Dynamic depth sorting by Y position
      spriteData.container.zIndex = Math.round(state.currentPosition.y);

      // Character frame animation
      let frameIndex = 0;
      if (isMoving) {
        // Dynamic walking animation with leg strides and arm swinging
        frameIndex = Math.floor(this.animTick / 8) % 2 === 0 ? 6 : 7;
      } else if (state.status === "ACTIVE") {
        frameIndex = Math.floor(this.animTick / 14) % 2 === 0 ? 2 : 3;
      } else if (state.status === "WAITING_FOR_APPROVAL") {
        frameIndex = 4;
      } else if (state.status === "ERROR") {
        frameIndex = 5;
      } else {
        frameIndex = !this.reducedMotion && Math.floor(this.animTick / 30) % 2 === 0 ? 1 : 0;
      }
      spriteData.sprite.texture = SpriteGenerator.getAgentTexture(state.role, frameIndex);

      // Selection ring
      const isSelected = this.selectedAgentId === agentId;
      spriteData.selectionRing.clear();
      if (isSelected) {
        spriteData.selectionRing.ellipse(0, 0, 16, 7);
        spriteData.selectionRing.stroke({ width: 2, color: 0xd2f832 });
        spriteData.selectionRing.fill({ color: 0xd2f832, alpha: 0.25 });
      }

      // Floating status pill positioning above character head
      spriteData.pillText.text = state.displayName;
      const textW = spriteData.pillText.width;
      const pillW = textW + 24;
      const pillH = 18;

      spriteData.pillContainer.visible = true;
      spriteData.pillContainer.position.set(0, -54);

      spriteData.pillBg.clear();
      spriteData.pillBg.roundRect(-pillW / 2, -pillH / 2, pillW, pillH, pillH / 2);
      spriteData.pillBg.fill({ color: 0x090a0f, alpha: 0.95 });
      spriteData.pillBg.stroke({ width: 1, color: 0x222738 });

      // Live status dot color
      let dotColor = 0x22c55e; // Default emerald
      if (state.status === "ACTIVE") {
        dotColor = 0x38bdf8; // Sky blue working
      } else if (state.status === "WAITING_FOR_APPROVAL") {
        dotColor = 0xf59e0b; // Amber
      } else if (state.status === "ERROR") {
        dotColor = 0xef4444; // Rose red
      } else if (!state.enabled || state.status === "NOT_ACTIVATED") {
        dotColor = 0x64748b; // Slate standby
      }

      spriteData.pillDot.clear();
      spriteData.pillDot.circle(-pillW / 2 + 8, 0, 3);
      spriteData.pillDot.fill({ color: dotColor });

      spriteData.pillText.position.set(-pillW / 2 + 15, 0);

      // Speech / Action bubble (if agent has active individual speech and not approval mode)
      if (state.bubbleText && !this.isApprovalPending) {
        spriteData.bubbleContainer.visible = true;
        spriteData.bubbleText.text = state.bubbleText;

        const bWidth = spriteData.bubbleText.width + 16;
        const bHeight = spriteData.bubbleText.height + 8;

        spriteData.bubbleBg.clear();
        let bgColor = 0x181a20;
        let borderColor = 0x323846;

        if (state.bubbleType === "working") {
          bgColor = 0x064e3b;
          borderColor = 0x10b981;
        } else if (state.bubbleType === "waiting") {
          bgColor = 0x78350f;
          borderColor = 0xf59e0b;
        }

        spriteData.bubbleBg.roundRect(-bWidth / 2, -bHeight - 76, bWidth, bHeight, 6);
        spriteData.bubbleBg.fill({ color: bgColor, alpha: 0.95 });
        spriteData.bubbleBg.stroke({ width: 1.5, color: borderColor });

        spriteData.bubbleText.position.set(-bWidth / 2 + 8, -bHeight - 72);
      } else {
        spriteData.bubbleContainer.visible = false;
      }
    }

    // Remove stale agent sprites
    for (const [cachedId, cachedData] of this.agentSprites.entries()) {
      if (!agents[cachedId]) {
        this.characterLayer.removeChild(cachedData.container);
        cachedData.container.destroy({ children: true });
        this.agentSprites.delete(cachedId);
      }
    }
  }

  private update(): void {
    this.animTick++;

    // Central approval banner pulse
    this.updateTableApprovalBubble();

    // Subtle neon lights shimmering
    if (!this.reducedMotion) {
      const pulse1 = 0.12 + 0.04 * Math.sin(this.animTick * 0.06);
      this.neonDaftarGlow.alpha = pulse1;

      const pulse2 = 0.12 + 0.04 * Math.cos(this.animTick * 0.05);
      this.neonMakeIdeasGlow.alpha = pulse2;
    }

    if (this.latestAgents) {
      this.renderAgentFrame();
    }
  }

  public resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    if (this.app) {
      this.app.renderer.resize(width, height);
      this.centerCamera();
    }
  }

  public setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  public destroy(): void {
    this.isDestroyed = true;
    if (this.app) {
      try {
        if (this.app.ticker) {
          this.app.ticker.remove(this.update, this);
        }
        this.app.destroy(true, { children: true, texture: false });
      } catch {
        // Ignore teardown errors
      }
      this.app = null;
    }
    this.agentSprites.clear();
  }
}
