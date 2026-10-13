import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
} from "pixi.js";
import { OFFICE_ZONES } from "./adapter/OfficeEventAdapter";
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

  // Scene Graph Containers
  private worldContainer: Container = new Container();
  private floorLayer: Container = new Container();
  private furnitureLayer: Container = new Container();
  private characterLayer: Container = new Container();
  private overlayLayer: Container = new Container();

  // Internal state
  private agentSprites: Map<
    string,
    {
      container: Container;
      sprite: Sprite;
      shadow: Graphics;
      nameText: Text;
      selectionRing: Graphics;
      bubbleContainer: Container;
      bubbleBackground: Graphics;
      bubbleText: Text;
    }
  > = new Map();

  private approvalBeaconSprite: Sprite | null = null;
  private selectedAgentId: string | null = null;
  private isApprovalPending: boolean = false;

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
  }

  async init(): Promise<void> {
    this.app = new Application();
    await this.app.init({
      canvas: this.canvas,
      width: this.width,
      height: this.height,
      backgroundColor: 0x0b0d13, // Dark obsidian graphite
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
      roundPixels: true,
    });

    if (this.isDestroyed) return;

    // Build Scene Graph
    this.app.stage.addChild(this.worldContainer);
    this.worldContainer.addChild(this.floorLayer);
    this.worldContainer.addChild(this.furnitureLayer);
    this.worldContainer.addChild(this.characterLayer);
    this.worldContainer.addChild(this.overlayLayer);

    // Initial world center
    this.centerCamera();

    // Render static office architecture
    this.buildOfficeFloor();
    this.buildOfficeFurniture();

    // Setup Interaction Listeners
    this.setupInteractions();

    // Start render ticker
    this.app.ticker.add(this.update, this);
  }

  private centerCamera(): void {
    const officeWidth = 920;
    const officeHeight = 640;
    this.cameraScale = Math.min(
      this.width / (officeWidth + 80),
      this.height / (officeHeight + 80),
      1.15
    );
    this.cameraOffset.x = (this.width - officeWidth * this.cameraScale) / 2;
    this.cameraOffset.y = (this.height - officeHeight * this.cameraScale) / 2;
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
    this.cameraScale = 1.3;
    this.cameraOffset.x = this.width / 2 - agent.currentPosition.x * this.cameraScale;
    this.cameraOffset.y = this.height / 2 - agent.currentPosition.y * this.cameraScale;
    this.applyCameraTransform();
  }

  private setupInteractions(): void {
    // Pan via canvas drag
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

    // Zoom via wheel
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      const newScale = Math.min(Math.max(this.cameraScale * zoomFactor, 0.6), 2.2);

      // Zoom towards mouse position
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

  /**
   * Builds the foundational floor tiles, room borders, and zone rugs
   */
  private buildOfficeFloor(): void {
    const g = new Graphics();

    // 1. Base floor (Dark graphite tiles)
    g.rect(20, 20, 880, 600);
    g.fill({ color: 0x11141c });

    // Grid lines for tile effect
    g.stroke({ width: 1, color: 0x1a1f2c, alpha: 0.6 });
    for (let x = 20; x <= 900; x += 32) {
      g.moveTo(x, 20);
      g.lineTo(x, 620);
    }
    for (let y = 20; y <= 620; y += 32) {
      g.moveTo(20, y);
      g.lineTo(900, y);
    }
    g.stroke();

    // 2. Planning Hub: Warm wooden parquet floor
    const pBounds = OFFICE_ZONES.PLANNING_HUB.bounds;
    g.roundRect(pBounds.x - 10, pBounds.y - 10, pBounds.width + 20, pBounds.height + 20, 10);
    g.fill({ color: 0x271911 }); // Walnut brown
    g.stroke({ width: 2, color: 0x3d271b });

    // Parquet plank stripes
    for (let py = pBounds.y; py < pBounds.y + pBounds.height; py += 16) {
      g.moveTo(pBounds.x - 8, py);
      g.lineTo(pBounds.x + pBounds.width + 8, py);
      g.stroke({ width: 1, color: 0x1d120a, alpha: 0.5 });
    }

    // 3. PM Lab: Tech Charcoal Floor with subtle teal border
    const pmBounds = OFFICE_ZONES.PM_LAB.bounds;
    g.roundRect(pmBounds.x - 10, pmBounds.y - 10, pmBounds.width + 20, pmBounds.height + 20, 10);
    g.fill({ color: 0x161c24 });
    g.stroke({ width: 1.5, color: 0x22303e });

    // 4. Engineering Pit: Slate Floor with lime divider mark
    const engBounds = OFFICE_ZONES.ENGINEERING_PIT.bounds;
    g.roundRect(engBounds.x - 10, engBounds.y - 10, engBounds.width + 20, engBounds.height + 20, 10);
    g.fill({ color: 0x141822 });
    g.stroke({ width: 1.5, color: 0x242c3d });

    // 5. Review Corner: Deep plum tinted graphite floor
    const revBounds = OFFICE_ZONES.REVIEW_CORNER.bounds;
    g.roundRect(revBounds.x - 10, revBounds.y - 10, revBounds.width + 20, revBounds.height + 20, 10);
    g.fill({ color: 0x1c1626 });
    g.stroke({ width: 1.5, color: 0x332544 });

    // 6. Lounge & Coffee Bar: Plush emerald woven carpet
    const lBounds = OFFICE_ZONES.LOUNGE_AREA.bounds;
    g.roundRect(lBounds.x - 10, lBounds.y - 10, lBounds.width + 20, lBounds.height + 20, 12);
    g.fill({ color: 0x0f2724 });
    g.stroke({ width: 2, color: 0x16433e });

    // 7. Perimeter Outer Walls & Architectural dividers
    g.roundRect(16, 16, 888, 608, 12);
    g.stroke({ width: 6, color: 0x1f2638 });

    // Wall top trim (Lime brand accent stripe)
    g.moveTo(16, 16);
    g.lineTo(904, 16);
    g.stroke({ width: 3, color: 0xa3e635, alpha: 0.85 });

    // Interior divider partition (Glass architectural wall between Planning and PM lab)
    g.moveTo(550, 40);
    g.lineTo(550, 290);
    g.stroke({ width: 4, color: 0x29354d, alpha: 0.7 });

    // Horizontal divider between top labs and bottom pit
    g.moveTo(160, 420);
    g.lineTo(860, 420);
    g.stroke({ width: 2, color: 0x232c3f, alpha: 0.5 });

    this.floorLayer.addChild(g);

    // Zone labels (crisp small typography)
    this.createZoneLabels();
  }

  private createZoneLabels(): void {
    const labelStyle = new TextStyle({
      fontFamily: "Inter, sans-serif",
      fontSize: 10,
      fontWeight: "600",
      fill: 0x64748b,
      letterSpacing: 1,
    });

    Object.values(OFFICE_ZONES).forEach((zone) => {
      const text = new Text({
        text: zone.name.toUpperCase(),
        style: labelStyle,
      });
      text.position.set(zone.bounds.x, zone.bounds.y - 6);
      text.alpha = 0.5;
      this.floorLayer.addChild(text);
    });
  }

  /**
   * Places furniture sprites into the scene
   */
  private buildOfficeFurniture(): void {
    // 1. Whiteboard in Planning Hub
    const whiteboard = new Sprite(SpriteGenerator.getWhiteboardTexture());
    whiteboard.position.set(310, 80);
    this.furnitureLayer.addChild(whiteboard);

    // 2. Planning Table in Planning Hub
    const planningTable = new Sprite(SpriteGenerator.getPlanningTableTexture());
    planningTable.position.set(290, 160);
    this.furnitureLayer.addChild(planningTable);

    // 3. PM Lab Desk
    const pmDesk = new Sprite(SpriteGenerator.getPMDeskTexture());
    pmDesk.position.set(630, 160);
    this.furnitureLayer.addChild(pmDesk);

    // 4. Engineering Pit Workstations
    const engDesk1 = new Sprite(SpriteGenerator.getEngineerDeskTexture());
    engDesk1.position.set(190, 490);
    this.furnitureLayer.addChild(engDesk1);

    const engDesk2 = new Sprite(SpriteGenerator.getEngineerDeskTexture());
    engDesk2.position.set(330, 490);
    this.furnitureLayer.addChild(engDesk2);

    // Server rack in engineering corner
    const serverRack = new Sprite(SpriteGenerator.getServerRackTexture());
    serverRack.position.set(450, 480);
    this.furnitureLayer.addChild(serverRack);

    // 5. Reviewer Station Desk
    const reviewerDesk = new Sprite(SpriteGenerator.getReviewerDeskTexture());
    reviewerDesk.position.set(640, 490);
    this.furnitureLayer.addChild(reviewerDesk);

    // 6. Approval Zone: Beacon on floor & Presentation podium
    const beacon = new Sprite(SpriteGenerator.getApprovalBeaconTexture());
    beacon.anchor.set(0.5);
    beacon.position.set(500, 360);
    this.furnitureLayer.addChild(beacon);
    this.approvalBeaconSprite = beacon;

    const podium = new Sprite(SpriteGenerator.getApprovalPodiumTexture());
    podium.anchor.set(0.5, 0.7);
    podium.position.set(500, 350);
    this.furnitureLayer.addChild(podium);

    // 7. Lounge Furniture
    const espresso = new Sprite(SpriteGenerator.getEspressoMachineTexture());
    espresso.position.set(65, 230);
    this.furnitureLayer.addChild(espresso);

    const waterCooler = new Sprite(SpriteGenerator.getWaterCoolerTexture());
    waterCooler.position.set(120, 230);
    this.furnitureLayer.addChild(waterCooler);

    // Plants in corners
    const monstera1 = new Sprite(SpriteGenerator.getMonsteraTexture());
    monstera1.position.set(40, 42);
    this.furnitureLayer.addChild(monstera1);

    const monstera2 = new Sprite(SpriteGenerator.getMonsteraTexture());
    monstera2.position.set(840, 42);
    this.furnitureLayer.addChild(monstera2);

    const monstera3 = new Sprite(SpriteGenerator.getMonsteraTexture());
    monstera3.position.set(840, 540);
    this.furnitureLayer.addChild(monstera3);
  }

  /**
   * Synchronizes visual agent sprites with the latest agent state map
   */
  public updateAgents(
    agents: AgentVisualStateMap,
    selectedAgentId?: string | null,
    isApprovalPending?: boolean
  ): void {
    this.selectedAgentId = selectedAgentId ?? null;
    this.isApprovalPending = isApprovalPending ?? false;

    for (const [agentId, state] of Object.entries(agents)) {
      let spriteData = this.agentSprites.get(agentId);

      if (!spriteData) {
        // Create container for agent
        const container = new Container();
        container.eventMode = "static";
        container.cursor = "pointer";

        container.on("pointerdown", (e) => {
          e.stopPropagation();
          if (this.onSelectAgent) {
            this.onSelectAgent(agentId);
          }
        });

        // Selection ring
        const selectionRing = new Graphics();
        container.addChild(selectionRing);

        // Shadow
        const shadow = new Graphics();
        shadow.ellipse(14, 33, 10, 3);
        shadow.fill({ color: 0x000000, alpha: 0.4 });
        container.addChild(shadow);

        // Sprite
        const texture = SpriteGenerator.getAgentTexture(state.role, 0);
        const sprite = new Sprite(texture);
        container.addChild(sprite);

        // Name tag
        const nameText = new Text({
          text: state.displayName,
          style: new TextStyle({
            fontFamily: "Inter, sans-serif",
            fontSize: 10,
            fontWeight: "600",
            fill: 0xffffff,
          }),
        });
        nameText.anchor.set(0.5, 0);
        nameText.position.set(14, 38);
        container.addChild(nameText);

        // Speech / Status bubble
        const bubbleContainer = new Container();
        const bubbleBackground = new Graphics();
        const bubbleText = new Text({
          text: "",
          style: new TextStyle({
            fontFamily: "Inter, sans-serif",
            fontSize: 9,
            fontWeight: "500",
            fill: 0xffffff,
          }),
        });
        bubbleContainer.addChild(bubbleBackground);
        bubbleContainer.addChild(bubbleText);
        bubbleContainer.position.set(14, -18);
        container.addChild(bubbleContainer);

        this.characterLayer.addChild(container);

        spriteData = {
          container,
          sprite,
          shadow,
          nameText,
          selectionRing,
          bubbleContainer,
          bubbleBackground,
          bubbleText,
        };
        this.agentSprites.set(agentId, spriteData);
      }

      // Smooth position interpolation
      const dx = state.targetPosition.x - state.currentPosition.x;
      const dy = state.targetPosition.y - state.currentPosition.y;
      if (Math.hypot(dx, dy) > 2) {
        state.currentPosition.x += dx * 0.12;
        state.currentPosition.y += dy * 0.12;
      } else {
        state.currentPosition.x = state.targetPosition.x;
        state.currentPosition.y = state.targetPosition.y;
      }

      spriteData.container.position.set(
        state.currentPosition.x - 14,
        state.currentPosition.y - 18
      );

      // Dim unactivated agents
      spriteData.container.alpha = state.enabled ? 1.0 : 0.45;

      // Update frame based on state & animation tick
      let frameIndex = 0;
      if (state.status === "ACTIVE") {
        frameIndex = Math.floor(this.animTick / 15) % 2 === 0 ? 2 : 3;
      } else if (state.status === "WAITING_FOR_APPROVAL") {
        frameIndex = 4;
      } else if (state.status === "ERROR") {
        frameIndex = 5;
      } else {
        // Idle
        frameIndex = !this.reducedMotion && Math.floor(this.animTick / 30) % 2 === 0 ? 1 : 0;
      }
      spriteData.sprite.texture = SpriteGenerator.getAgentTexture(state.role, frameIndex);

      // Selection Ring
      const isSelected = this.selectedAgentId === agentId;
      spriteData.selectionRing.clear();
      if (isSelected) {
        spriteData.selectionRing.ellipse(14, 33, 14, 5);
        spriteData.selectionRing.stroke({ width: 2, color: 0xa3e635 }); // Lime highlight
        spriteData.selectionRing.fill({ color: 0xa3e635, alpha: 0.15 });
      }

      // Speech / Status bubble
      if (state.bubbleText) {
        spriteData.bubbleContainer.visible = true;
        spriteData.bubbleText.text = state.bubbleText;
        spriteData.bubbleText.position.set(6, 3);

        const bWidth = spriteData.bubbleText.width + 12;
        const bHeight = spriteData.bubbleText.height + 6;

        spriteData.bubbleBackground.clear();

        let bgColor = 0x1f2937; // Default graphite
        let borderColor = 0x374151;

        if (state.bubbleType === "working") {
          bgColor = 0x064e3b; // Deep emerald
          borderColor = 0x10b981;
        } else if (state.bubbleType === "waiting") {
          bgColor = 0x78350f; // Deep amber
          borderColor = 0xf59e0b;
        } else if (state.bubbleType === "error") {
          bgColor = 0x7f1d1d; // Deep rose
          borderColor = 0xef4444;
        }

        spriteData.bubbleBackground.roundRect(-bWidth / 2, -bHeight - 4, bWidth, bHeight, 6);
        spriteData.bubbleBackground.fill({ color: bgColor, alpha: 0.95 });
        spriteData.bubbleBackground.stroke({ width: 1, color: borderColor });

        // Little speech pointer triangle
        spriteData.bubbleBackground.moveTo(-3, -4);
        spriteData.bubbleBackground.lineTo(0, 0);
        spriteData.bubbleBackground.lineTo(3, -4);
        spriteData.bubbleBackground.fill({ color: bgColor });

        spriteData.bubbleText.position.set(-bWidth / 2 + 6, -bHeight - 1);
      } else {
        spriteData.bubbleContainer.visible = false;
      }
    }
  }

  /**
   * Main render / animation ticker loop
   */
  private update(): void {
    this.animTick++;

    // Approval beacon pulsing animation
    if (this.approvalBeaconSprite) {
      if (this.isApprovalPending && !this.reducedMotion) {
        const pulse = Math.sin(this.animTick * 0.05) * 0.1 + 1.0;
        this.approvalBeaconSprite.scale.set(pulse);
        this.approvalBeaconSprite.alpha = 0.9;
        this.approvalBeaconSprite.rotation += 0.005;
      } else {
        this.approvalBeaconSprite.scale.set(1.0);
        this.approvalBeaconSprite.alpha = 0.4;
      }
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
      this.app.ticker.remove(this.update, this);
      this.app.destroy(true, { children: true, texture: false });
      this.app = null;
    }
    this.agentSprites.clear();
  }
}
