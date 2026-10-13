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
    this.cameraScale = 1.35;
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
   * Handcrafted warm indie-game architecture: parquet oak floor and wainscot timber walls.
   */
  private buildOfficeFloor(): void {
    const g = new Graphics();

    // 1. Foundation warm parquet floor (900 x 620)
    g.roundRect(20, 20, 880, 600, 8);
    g.fill({ color: 0x785135 }); // Rich warm oak

    // Parquet timber plank stripes (32px horizontal bands with alternating grain)
    for (let y = 20; y <= 620; y += 24) {
      g.moveTo(20, y);
      g.lineTo(900, y);
      g.stroke({ width: 1, color: 0x5a3922, alpha: 0.5 });

      // Staggered vertical plank joints
      const xOffset = (y / 24) % 2 === 0 ? 0 : 32;
      for (let x = 20 + xOffset; x <= 900; x += 64) {
        g.moveTo(x, y);
        g.lineTo(x, y + 24);
        g.stroke({ width: 1, color: 0x5a3922, alpha: 0.35 });
      }
    }

    // 2. Planning Studio Area: Rich dark walnut parquet inlay
    const pBounds = OFFICE_ZONES.PLANNING_HUB.bounds;
    g.roundRect(pBounds.x - 10, pBounds.y - 10, pBounds.width + 20, pBounds.height + 20, 10);
    g.fill({ color: 0x543621 });
    g.stroke({ width: 2, color: 0x3d2516 });

    // 3. Outer Walls & Wainscoting
    // Outer perimeter thick wall
    g.roundRect(16, 16, 888, 608, 10);
    g.stroke({ width: 8, color: 0x2e1e14 });

    // Wall top trim (Deep espresso wood finish)
    g.roundRect(12, 12, 896, 616, 12);
    g.stroke({ width: 4, color: 0x1f140d });

    // Subtle acid chartreuse indicator hairline along north wall
    g.moveTo(20, 20);
    g.lineTo(900, 20);
    g.stroke({ width: 2, color: 0xd2f832, alpha: 0.7 });

    // Interior architectural glass partition between Planning and Spec Corner
    g.moveTo(215, 30);
    g.lineTo(215, 310);
    g.stroke({ width: 3, color: 0x3b2b20, alpha: 0.7 });

    this.floorLayer.addChild(g);
  }

  /**
   * Builds and places handcrafted pixel furniture into the scene.
   */
  private buildOfficeFurniture(): void {
    // 1. North Wall Art & Signs
    const officeSign = new Sprite(SpriteGenerator.getOfficeSignTexture());
    officeSign.position.set(400 - officeSign.width / 2, 28);
    this.furnitureLayer.addChild(officeSign);

    const whiteboard = new Sprite(SpriteGenerator.getWhiteboardTexture());
    whiteboard.position.set(240, 34);
    this.furnitureLayer.addChild(whiteboard);

    const poster = new Sprite(SpriteGenerator.getWallPosterTexture());
    poster.position.set(780, 28);
    this.furnitureLayer.addChild(poster);

    // 2. Planning Studio: Executive walnut table
    const planningTable = new Sprite(SpriteGenerator.getPlanningTableTexture());
    planningTable.position.set(310, 175);
    this.furnitureLayer.addChild(planningTable);

    // 3. Product & Spec Corner (Top-Left)
    const pmDesk = new Sprite(SpriteGenerator.getPMDeskTexture());
    pmDesk.position.set(80, 160);
    this.furnitureLayer.addChild(pmDesk);

    const bookshelf1 = new Sprite(SpriteGenerator.getBookshelfTexture());
    bookshelf1.position.set(30, 80);
    this.furnitureLayer.addChild(bookshelf1);

    // 4. Approval Lounge (Top-Right)
    // Cozy patterned area rug
    const rug = new Sprite(SpriteGenerator.getPatternedRugTexture());
    rug.position.set(650, 140);
    this.furnitureLayer.addChild(rug);

    // Plush cognac leather sofa
    const sofa = new Sprite(SpriteGenerator.getLeatherSofaTexture());
    sofa.position.set(675, 125);
    this.furnitureLayer.addChild(sofa);

    // Round wooden coffee table
    const coffeeTable = new Sprite(SpriteGenerator.getCoffeeTableTexture());
    coffeeTable.position.set(698, 185);
    this.furnitureLayer.addChild(coffeeTable);

    // Sleeping orange tabby cat on the rug!
    const cat = new Sprite(SpriteGenerator.getSleepingCatTexture());
    cat.position.set(745, 195);
    this.furnitureLayer.addChild(cat);

    // Tall brass floor lamp
    const floorLamp = new Sprite(SpriteGenerator.getFloorLampTexture());
    floorLamp.position.set(625, 110);
    this.furnitureLayer.addChild(floorLamp);

    // 5. Engineering Pit (Bottom-Left)
    const engDesk = new Sprite(SpriteGenerator.getEngineerDeskTexture());
    engDesk.position.set(255, 435);
    this.furnitureLayer.addChild(engDesk);

    const serverRack = new Sprite(SpriteGenerator.getServerRackTexture());
    serverRack.position.set(400, 430);
    this.furnitureLayer.addChild(serverRack);

    // 6. Review Corner (Bottom-Right)
    const revDesk = new Sprite(SpriteGenerator.getReviewerDeskTexture());
    revDesk.position.set(585, 435);
    this.furnitureLayer.addChild(revDesk);

    const bookshelf2 = new Sprite(SpriteGenerator.getBookshelfTexture());
    bookshelf2.position.set(770, 420);
    this.furnitureLayer.addChild(bookshelf2);

    // 7. Breakroom / Coffee Bar (Left-Center)
    const espressoBar = new Sprite(SpriteGenerator.getEspressoBarTexture());
    espressoBar.position.set(40, 370);
    this.furnitureLayer.addChild(espressoBar);

    const waterCooler = new Sprite(SpriteGenerator.getWaterCoolerTexture());
    waterCooler.position.set(120, 370);
    this.furnitureLayer.addChild(waterCooler);

    // 8. Lush indoor plants
    const plant1 = new Sprite(SpriteGenerator.getMonsteraTexture());
    plant1.position.set(35, 270);
    this.furnitureLayer.addChild(plant1);

    const plant2 = new Sprite(SpriteGenerator.getMonsteraTexture());
    plant2.position.set(820, 160);
    this.furnitureLayer.addChild(plant2);

    const plant3 = new Sprite(SpriteGenerator.getMonsteraTexture());
    plant3.position.set(510, 445);
    this.furnitureLayer.addChild(plant3);
  }

  /**
   * Warm ambient lighting overlay: Amber glow over lamps and workstations for cozy indie game atmosphere.
   */
  private buildAmbientLighting(): void {
    const g = new Graphics();

    const drawAmberGlow = (cx: number, cy: number, radius: number, alpha: number) => {
      // Warm golden glow
      g.circle(cx, cy, radius);
      g.fill({ color: 0xfbbf24, alpha });
    };

    // Glow over Planning table
    drawAmberGlow(400, 220, 140, 0.08);

    // Glow over Approval Lounge floor lamp
    drawAmberGlow(640, 150, 110, 0.12);

    // Glow over Engineer monitors (cool tech cyan tint)
    g.circle(310, 450, 75);
    g.fill({ color: 0x38bdf8, alpha: 0.08 });

    // Glow over Reviewer monitor
    g.circle(630, 450, 75);
    g.fill({ color: 0xca8a04, alpha: 0.08 });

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
    this.selectedAgentId = selectedAgentId ?? null;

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
        shadow.ellipse(16, 36, 12, 4);
        shadow.fill({ color: 0x000000, alpha: 0.4 });
        container.addChild(shadow);

        // Sprite
        const texture = SpriteGenerator.getAgentTexture(state.role, 0);
        const sprite = new Sprite(texture);
        container.addChild(sprite);

        // Name tag (crisp, readable typography)
        const nameText = new Text({
          text: state.displayName,
          style: new TextStyle({
            fontFamily: "Inter, sans-serif",
            fontSize: 11,
            fontWeight: "700",
            fill: 0xffffff,
            stroke: { color: 0x000000, width: 3 },
          }),
        });
        nameText.anchor.set(0.5, 0);
        nameText.position.set(16, 40);
        container.addChild(nameText);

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
        bubbleContainer.position.set(16, -20);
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
        state.currentPosition.x - 16,
        state.currentPosition.y - 20
      );

      // Unactivated / off-duty agents rendered truthfully with dim opacity
      spriteData.container.alpha = state.enabled ? 1.0 : 0.5;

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
        spriteData.selectionRing.ellipse(16, 36, 16, 6);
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
  }

  private update(): void {
    this.animTick++;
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
