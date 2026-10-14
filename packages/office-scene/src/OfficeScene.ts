import {
  Application,
  Container,
  Graphics,
  Sprite,
  Text,
  TextStyle,
} from "pixi.js";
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
  private lightingLayer: Container = new Container();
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

  private selectedAgentId: string | null = null;
  private latestAgents: AgentVisualStateMap | null = null;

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
      backgroundColor: 0x090a0f, // Deep rich graphite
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
    this.worldContainer.addChild(this.lightingLayer);
    this.worldContainer.addChild(this.overlayLayer);

    // Initial world center
    this.centerCamera();

    // Render architectural layers
    this.buildOfficeFloor();
    this.buildOfficeFurniture();
    this.buildAmbientLighting();

    // Setup Interaction Listeners
    this.setupInteractions();

    // Start render ticker
    this.app.ticker.add(this.update, this);
  }

  private centerCamera(): void {
    const officeWidth = 840;
    const officeHeight = 540;
    const padding = 28;
    const scaleX = (this.width - padding * 2) / officeWidth;
    const scaleY = (this.height - padding * 2) / officeHeight;
    this.cameraScale = Math.max(0.85, Math.min(scaleX, scaleY, 1.45));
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
    this.cameraScale = 1.45;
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

  /**
   * Handcrafted warm indie-game architecture:
   * North wall with timber wainscot paneling, baseboards, double windows to night city,
   * parquet oak floor, tech slate tile pit, and breakroom terracotta tile.
   */
  private buildOfficeFloor(): void {
    const g = new Graphics();

    // 1. North Wall (y: 16 to 90) - Dark architectural timber paneling
    g.rect(16, 16, 808, 74);
    g.fill({ color: 0x2e1b10 }); // Deep rich espresso wall

    // Vertical panel slats
    for (let x = 16; x <= 824; x += 16) {
      g.moveTo(x, 16);
      g.lineTo(x, 90);
      g.stroke({ width: 1, color: 0x1d1109, alpha: 0.7 });
    }

    // Top crown molding
    g.rect(16, 16, 808, 4);
    g.fill({ color: 0x3d2415 });

    // Solid wood baseboard molding along bottom of wall
    g.rect(16, 86, 808, 6);
    g.fill({ color: 0x180e07 });

    // 2. Foundation warm parquet floor (y: 92 to 516, x: 16 to 824)
    g.rect(16, 92, 808, 424);
    g.fill({ color: 0x785135 }); // Rich warm golden oak

    // Parquet timber plank stripes (24px horizontal bands)
    for (let y = 92; y <= 516; y += 24) {
      g.moveTo(16, y);
      g.lineTo(824, y);
      g.stroke({ width: 1, color: 0x5a3922, alpha: 0.45 });

      // Staggered vertical plank joints
      const xOffset = (y / 24) % 2 === 0 ? 0 : 32;
      for (let x = 16 + xOffset; x <= 824; x += 64) {
        g.moveTo(x, y);
        g.lineTo(x, y + 24);
        g.stroke({ width: 1, color: 0x5a3922, alpha: 0.3 });
      }
    }

    // 3. Wall shadow under north wall
    g.rect(16, 92, 808, 8);
    g.fill({ color: 0x000000, alpha: 0.3 });

    // 7. Outer perimeter thick wall casing
    g.roundRect(12, 12, 816, 508, 8);
    g.stroke({ width: 6, color: 0x1a0e07 });

    this.floorLayer.addChild(g);
  }

  /**
   * Builds and places handcrafted pixel furniture and fixtures into the scene.
   */
  private buildOfficeFurniture(): void {
    // 1. North Wall Windows to Night Sky
    const leftWindow = new Sprite(SpriteGenerator.getOfficeWindowTexture());
    leftWindow.position.set(70, 26);
    this.furnitureLayer.addChild(leftWindow);

    const rightWindow = new Sprite(SpriteGenerator.getOfficeWindowTexture());
    rightWindow.position.set(650, 26);
    this.furnitureLayer.addChild(rightWindow);

    // 2. North Wall Whiteboard, Neon Sign & Poster
    const whiteboard = new Sprite(SpriteGenerator.getWhiteboardTexture());
    whiteboard.position.set(220, 26);
    this.furnitureLayer.addChild(whiteboard);

    const officeSign = new Sprite(SpriteGenerator.getOfficeSignTexture());
    officeSign.position.set(360, 24);
    this.furnitureLayer.addChild(officeSign);

    const poster = new Sprite(SpriteGenerator.getWallPosterTexture());
    poster.position.set(510, 22);
    this.furnitureLayer.addChild(poster);

    // 3. Central Collaboration Studio: Large Persian Area Rug & Table (Reference 03)
    const centralRug = new Sprite(SpriteGenerator.getPatternedRugTexture());
    centralRug.scale.set(1.5, 1.4);
    centralRug.position.set(310, 155);
    this.furnitureLayer.addChild(centralRug);

    const planningTable = new Sprite(SpriteGenerator.getPlanningTableTexture());
    planningTable.position.set(330, 185);
    this.furnitureLayer.addChild(planningTable);

    // 4. North Wall Lounge Sofa & Sleeping Cat (directly beneath illuminated sign)
    const sofa = new Sprite(SpriteGenerator.getLeatherSofaTexture());
    sofa.position.set(340, 75);
    this.furnitureLayer.addChild(sofa);

    const cat = new Sprite(SpriteGenerator.getSleepingCatTexture());
    cat.position.set(415, 85);
    this.furnitureLayer.addChild(cat);

    // 5. Product & Spec Corner (West)
    const pmDesk = new Sprite(SpriteGenerator.getPMDeskTexture());
    pmDesk.position.set(70, 170);
    this.furnitureLayer.addChild(pmDesk);

    const pmChair = new Sprite(SpriteGenerator.getSwivelChairTexture());
    pmChair.position.set(105, 185);
    this.furnitureLayer.addChild(pmChair);

    const bookshelf1 = new Sprite(SpriteGenerator.getBookshelfTexture());
    bookshelf1.position.set(24, 100);
    this.furnitureLayer.addChild(bookshelf1);

    const plant1 = new Sprite(SpriteGenerator.getMonsteraTexture());
    plant1.position.set(28, 255);
    this.furnitureLayer.addChild(plant1);

    // 6. Approval Corner (Top-Right)
    const floorLamp = new Sprite(SpriteGenerator.getFloorLampTexture());
    floorLamp.position.set(640, 95);
    this.furnitureLayer.addChild(floorLamp);

    const coffeeTable = new Sprite(SpriteGenerator.getCoffeeTableTexture());
    coffeeTable.position.set(675, 160);
    this.furnitureLayer.addChild(coffeeTable);

    const plant2 = new Sprite(SpriteGenerator.getMonsteraTexture());
    plant2.position.set(775, 135);
    this.furnitureLayer.addChild(plant2);

    // 7. Engineering Station (Bottom-Left)
    const engDesk = new Sprite(SpriteGenerator.getEngineerDeskTexture());
    engDesk.position.set(170, 385);
    this.furnitureLayer.addChild(engDesk);

    const engChair = new Sprite(SpriteGenerator.getSwivelChairTexture());
    engChair.position.set(215, 400);
    this.furnitureLayer.addChild(engChair);

    const serverRack = new Sprite(SpriteGenerator.getServerRackTexture());
    serverRack.position.set(285, 380);
    this.furnitureLayer.addChild(serverRack);

    // 8. Review Corner (Bottom-Right)
    const revDesk = new Sprite(SpriteGenerator.getReviewerDeskTexture());
    revDesk.position.set(530, 385);
    this.furnitureLayer.addChild(revDesk);

    const revChair = new Sprite(SpriteGenerator.getSwivelChairTexture());
    revChair.position.set(575, 400);
    this.furnitureLayer.addChild(revChair);

    const bookshelf2 = new Sprite(SpriteGenerator.getBookshelfTexture());
    bookshelf2.position.set(765, 380);
    this.furnitureLayer.addChild(bookshelf2);

    const plant3 = new Sprite(SpriteGenerator.getMonsteraTexture());
    plant3.position.set(480, 410);
    this.furnitureLayer.addChild(plant3);

    // 9. Breakroom / Refreshments (West Bottom)
    const espressoBar = new Sprite(SpriteGenerator.getEspressoBarTexture());
    espressoBar.position.set(35, 365);
    this.furnitureLayer.addChild(espressoBar);

    const waterCooler = new Sprite(SpriteGenerator.getWaterCoolerTexture());
    waterCooler.position.set(105, 365);
    this.furnitureLayer.addChild(waterCooler);

    // 10. South Entrance: Doormat, Sleeping Puppy & Entryway Ficus (Reference 03)
    const doormat = new Sprite(SpriteGenerator.getDoormatTexture());
    doormat.position.set(365, 465);
    this.furnitureLayer.addChild(doormat);

    const sleepingDog = new Sprite(SpriteGenerator.getSleepingDogTexture());
    sleepingDog.position.set(240, 445);
    this.furnitureLayer.addChild(sleepingDog);

    const ficusLeft = new Sprite(SpriteGenerator.getMonsteraTexture());
    ficusLeft.position.set(315, 445);
    this.furnitureLayer.addChild(ficusLeft);

    const ficusRight = new Sprite(SpriteGenerator.getMonsteraTexture());
    ficusRight.position.set(485, 445);
    this.furnitureLayer.addChild(ficusRight);
  }

  /**
   * Warm ambient illumination: subtle floor lamp glow without blurry translucent circles.
   */
  private buildAmbientLighting(): void {
    const g = new Graphics();

    // Subtle downlight from lounge lamp
    g.poly([
      { x: 620, y: 125 },
      { x: 650, y: 125 },
      { x: 665, y: 165 },
      { x: 605, y: 165 },
    ]);
    g.fill({ color: 0xfef08a, alpha: 0.06 });

    this.lightingLayer.addChild(g);
  }

  /**
   * Synchronizes visual agent sprites with the latest agent state map.
   */
  public updateAgents(
    agents: AgentVisualStateMap,
    selectedAgentId?: string | null,
    _isApprovalPending?: boolean
  ): void {
    this.latestAgents = agents;
    this.selectedAgentId = selectedAgentId ?? null;
    this.renderAgentFrame();
  }

  private renderAgentFrame(): void {
    const agents = this.latestAgents || {};

    for (const [agentId, state] of Object.entries(agents)) {
      let spriteData = this.agentSprites.get(agentId);

      if (!spriteData) {
        const container = new Container();
        container.eventMode = "static";
        container.cursor = "pointer";

        container.on("pointerdown", (e) => {
          e.stopPropagation();
          if (this.onSelectAgent) {
            this.onSelectAgent(agentId);
          }
        });

        // Selection highlight ring
        const selectionRing = new Graphics();
        container.addChild(selectionRing);

        // Shadow under agent
        const shadow = new Graphics();
        shadow.ellipse(18, 40, 14, 4);
        shadow.fill({ color: 0x000000, alpha: 0.4 });
        container.addChild(shadow);

        // Sprite
        const texture = SpriteGenerator.getAgentTexture(state.role, 0);
        const sprite = new Sprite(texture);
        container.addChild(sprite);

        // Floating Name Badge pill above agent head (Reference 03)
        const nameBadgeContainer = new Container();
        const badgeBg = new Graphics();
        const dot = new Graphics();
        dot.circle(8, 8, 2.5);
        dot.fill({ color: 0x22c55e });

        const nameText = new Text({
          text: state.displayName,
          style: new TextStyle({
            fontFamily: "Inter, sans-serif",
            fontSize: 9.5,
            fontWeight: "700",
            fill: 0xffffff,
          }),
        });
        nameText.position.set(15, 1.5);

        const badgeWidth = nameText.width + 22;
        badgeBg.roundRect(0, 0, badgeWidth, 16, 8);
        badgeBg.fill({ color: 0x0c0e14, alpha: 0.95 });
        badgeBg.stroke({ width: 1, color: 0x272b38 });

        nameBadgeContainer.addChild(badgeBg);
        nameBadgeContainer.addChild(dot);
        nameBadgeContainer.addChild(nameText);
        nameBadgeContainer.position.set(18 - badgeWidth / 2, -18);
        container.addChild(nameBadgeContainer);

        // Speech / Status bubble
        const bubbleContainer = new Container();
        const bubbleBackground = new Graphics();
        const bubbleText = new Text({
          text: "",
          style: new TextStyle({
            fontFamily: "Inter, sans-serif",
            fontSize: 10,
            fontWeight: "600",
            fill: 0xffffff,
          }),
        });
        bubbleContainer.addChild(bubbleBackground);
        bubbleContainer.addChild(bubbleText);
        bubbleContainer.position.set(18, -20);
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
        state.currentPosition.x - 18,
        state.currentPosition.y - 22
      );

      // Unactivated / off-duty agents rendered truthfully with legible 0.85 opacity
      spriteData.container.alpha = state.enabled ? 1.0 : 0.85;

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
        spriteData.selectionRing.ellipse(18, 40, 18, 7);
        spriteData.selectionRing.stroke({ width: 2.5, color: 0xd2f832 }); // Acid chartreuse
        spriteData.selectionRing.fill({ color: 0xd2f832, alpha: 0.2 });
      }

      // Speech / Status bubble
      if (state.bubbleText) {
        spriteData.bubbleContainer.visible = true;
        spriteData.bubbleText.text = state.bubbleText;
        spriteData.bubbleText.position.set(8, 4);

        const bWidth = spriteData.bubbleText.width + 16;
        const bHeight = spriteData.bubbleText.height + 8;

        spriteData.bubbleBackground.clear();

        let bgColor = 0x181a20;
        let borderColor = 0x323846;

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
        spriteData.bubbleBackground.stroke({ width: 1.5, color: borderColor });

        // Pointer triangle
        spriteData.bubbleBackground.moveTo(-3, -4);
        spriteData.bubbleBackground.lineTo(0, 0);
        spriteData.bubbleBackground.lineTo(3, -4);
        spriteData.bubbleBackground.fill({ color: bgColor });

        spriteData.bubbleText.position.set(-bWidth / 2 + 8, -bHeight);
      } else {
        spriteData.bubbleContainer.visible = false;
      }
    }

    // Remove stale agent sprites if any agents are removed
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
        // Ignore errors from partially initialized app during teardown
      }
      this.app = null;
    }
    this.agentSprites.clear();
  }
}
