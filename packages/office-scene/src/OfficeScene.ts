import {
  Application,
  Assets,
  Container,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  TextStyle,
  TextureSource,
} from "pixi.js";
import roomArtUrl from "./assets/office-studio-refined.png";
import { SpriteGenerator } from "./sprites/SpriteGenerator";
import { WaypointGraph, type Point } from "./pathfinding/WaypointGraph";
import type {
  AgentRole,
  AgentStatus,
  AgentVisualStateMap,
  CameraState,
} from "./types";

export interface OfficeSceneOptions {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  reducedMotion?: boolean;
  onSelectAgent?: (agentId: string) => void;
  onCameraChange?: (camera: CameraState) => void;
  onAgentPositionsChange?: (
    positions: Record<string, { x: number; y: number }>,
  ) => void;
}

interface AgentRenderState {
  currentX: number;
  currentY: number;
  targetDestination: Point;
  waypoints: Point[];
  facing: "down" | "up" | "left" | "right";
  isWalking: boolean;
  role: AgentRole;
  status: AgentStatus;
  displayName: string;
  enabled: boolean;
  bubbleText: string | null;
  bubbleType: string | null;
}

export class OfficeScene {
  private app: Application | null = null;
  private canvas: HTMLCanvasElement;
  private width: number;
  private height: number;
  private reducedMotion: boolean = false;
  private interactionCleanup?: () => void;
  private onSelectAgent?: (agentId: string) => void;
  private onCameraChange?: (camera: CameraState) => void;
  private onAgentPositionsChange?: (
    positions: Record<string, { x: number; y: number }>,
  ) => void;

  // Scene Dimensions matching Reference 03 (861 x 605)
  public readonly sceneWidth: number = 861;
  public readonly sceneHeight: number = 605;

  // Waypoint navigation graph
  private waypointGraph: WaypointGraph = new WaypointGraph();

  // Internal visual animation states (fully decoupled from React props)
  private agentRenderStates: Map<string, AgentRenderState> = new Map();

  // Scene Graph Containers
  private worldContainer: Container = new Container();
  private floorLayer: Container = new Container();
  private interactiveLayer: Container = new Container();
  private characterLayer: Container = new Container();
  private overlayLayer: Container = new Container();

  // Central Table Approval Bubble Container
  private tableApprovalBubble: Container = new Container();
  private tableApprovalBg: Graphics = new Graphics();
  private tableApprovalHeader: Text;

  // Internal Sprite References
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
  private isApprovalPending: boolean = false;

  // Animation tickers
  private animTick: number = 0;
  private isDestroyed: boolean = false;
  private lastReportedTick: number = 0;
  private hadWalkingAgents: boolean = false;

  // Camera Pan & Zoom state
  private isDragging: boolean = false;
  private dragStart: { x: number; y: number } = { x: 0, y: 0 };
  private cameraOffset: { x: number; y: number } = { x: 0, y: 0 };
  private cameraScale: number = 1.0;
  private cameraTransition: { x: number; y: number; scale: number; toX: number; toY: number; toScale: number; elapsed: number } | null = null;

  constructor(options: OfficeSceneOptions) {
    this.canvas = options.canvas;
    this.width = options.width;
    this.height = options.height;
    this.reducedMotion = options.reducedMotion ?? false;
    this.onSelectAgent = options.onSelectAgent;
    this.onCameraChange = options.onCameraChange;
    this.onAgentPositionsChange = options.onAgentPositionsChange;

    try {
      TextureSource.defaultOptions.scaleMode = "nearest";
    } catch {
      // Ignore if PixiJS environment not fully loaded
    }

    // Initialize texts for central approval notice
    this.tableApprovalHeader = new Text({
      text: "Awaiting approval",
      style: new TextStyle({
        fontFamily: "Inter, -apple-system, sans-serif",
        fontSize: 12,
        fontWeight: "800",
        fill: 0x272722,
        letterSpacing: 0.5,
      }),
    });
  }

  async init(): Promise<void> {
    this.canvas.width = this.width;
    this.canvas.height = this.height;
    const app = new Application();
    this.app = app;
    await app.init({
      canvas: this.canvas,
      width: this.width,
      height: this.height,
      backgroundColor: 0xf5f1df,
      resolution: window.devicePixelRatio || 1,
      autoDensity: true,
      roundPixels: true,
      preference: "webgl",
    });

    if (this.isDestroyed) {
      app.destroy(false, { children: true, texture: false });
      return;
    }

    await SpriteGenerator.loadPeople().catch(() => { /* Procedural characters remain available offline. */ });
    if (this.isDestroyed) return;

    // Build Scene Graph Hierarchy
    this.app.stage.addChild(this.worldContainer);
    this.worldContainer.addChild(this.floorLayer);
    this.worldContainer.addChild(this.interactiveLayer);
    this.characterLayer.sortableChildren = true;
    this.worldContainer.addChild(this.characterLayer);
    this.worldContainer.addChild(this.overlayLayer);

    // Initial camera positioning
    this.centerCamera();

    // Render architectural pixel room environment
    this.buildPixelArtOfficeEnvironment();

    // Setup Central Approval Bubble
    this.setupTableApprovalBubble();

    // Setup Interaction Listeners (Pan & Zoom)
    this.setupInteractions();

    // Start render ticker
    this.app.ticker.add(this.update, this);
  }

  private buildPixelArtOfficeEnvironment(): void {
    Assets.load(roomArtUrl)
      .then((texture) => {
        if (this.isDestroyed) return;
        texture.source.scaleMode = "linear";
        const roomSprite = new Sprite(texture);
        roomSprite.width = this.sceneWidth;
        roomSprite.height = this.sceneHeight;
        roomSprite.position.set(0, 0);
        this.floorLayer.removeChildren();
        this.floorLayer.addChild(roomSprite);
      })
      .catch((err) => {
        if (this.isDestroyed) return;
        console.warn("Could not load room art, falling back:", err);
        this.buildFallbackEnvironment();
      });
  }

  private buildFallbackEnvironment(): void {
    const g = new Graphics();
    g.rect(0, 0, this.sceneWidth, this.sceneHeight);
    g.fill({ color: 0x785135 });
    g.rect(260, 160, 340, 240);
    g.fill({ color: 0x6d2323 });
    g.roundRect(310, 200, 240, 150, 8);
    g.fill({ color: 0x4a2a16 });
    this.floorLayer.addChild(g);
  }

  private setupTableApprovalBubble(): void {
    // Positioned neatly in the upper lounge zone beneath the sign
    this.tableApprovalBubble.position.set(495, 125);
    this.tableApprovalBubble.visible = false;
    this.tableApprovalBubble.eventMode = "none";

    this.tableApprovalHeader.anchor.set(0.5, 0.5);
    this.tableApprovalHeader.position.set(0, 0);

    this.tableApprovalBubble.addChild(this.tableApprovalBg);
    this.tableApprovalBubble.addChild(this.tableApprovalHeader);

    this.overlayLayer.addChild(this.tableApprovalBubble);
  }

  private updateTableApprovalBubble(): void {
    if (!this.isApprovalPending) {
      this.tableApprovalBubble.visible = false;
      return;
    }

    this.tableApprovalBubble.visible = false;

    const pulseAlpha = this.reducedMotion
      ? 1
      : 0.88 + 0.12 * Math.sin(this.animTick * 0.08);
    const padX = 20;
    const totalW = this.tableApprovalHeader.width + padX * 2;
    const totalH = 28;

    this.tableApprovalBg.clear();
    this.tableApprovalBg.roundRect(-totalW / 2, -totalH / 2, totalW, totalH, 8);
    this.tableApprovalBg.fill({ color: 0xede16a, alpha: 0.96 });
    this.tableApprovalBg.stroke({
      width: 2,
      color: 0x272722,
      alpha: pulseAlpha,
    });
  }

  public centerCamera(): void {
    const scaleX = this.width / this.sceneWidth;
    const scaleY = this.height / this.sceneHeight;
    // Calculate best fit scale ensuring room fills view without excessive black letterboxing
    this.cameraScale = Math.min(scaleX, scaleY, 2.2);
    this.cameraOffset.x = (this.width - this.sceneWidth * this.cameraScale) / 2;
    this.cameraOffset.y =
      (this.height - this.sceneHeight * this.cameraScale) / 2;
    this.clampCamera();
    this.applyCameraTransform();
  }

  private clampCamera(): void {
    const scaledW = this.sceneWidth * this.cameraScale;
    const scaledH = this.sceneHeight * this.cameraScale;

    // Prevent dragging office completely into black void:
    // Ensure at least 40% of the office room remains visible inside the viewport bounds
    const minX = Math.min(
      (this.width - scaledW) / 2,
      this.width * 0.3 - scaledW,
    );
    const maxX = Math.max((this.width - scaledW) / 2, this.width * 0.7);
    const minY = Math.min(
      (this.height - scaledH) / 2,
      this.height * 0.3 - scaledH,
    );
    const maxY = Math.max((this.height - scaledH) / 2, this.height * 0.7);

    this.cameraOffset.x = Math.max(minX, Math.min(maxX, this.cameraOffset.x));
    this.cameraOffset.y = Math.max(minY, Math.min(maxY, this.cameraOffset.y));

    if (this.onCameraChange) {
      this.onCameraChange(this.getCameraState());
    }
  }

  private applyCameraTransform(): void {
    this.worldContainer.position.set(
      Math.round(this.cameraOffset.x),
      Math.round(this.cameraOffset.y),
    );
    this.worldContainer.scale.set(this.cameraScale);
  }

  public resetCamera(): void {
    this.cameraTransition = null;
    this.centerCamera();
  }

  public getCameraState(): CameraState {
    return {
      x: this.cameraOffset.x,
      y: this.cameraOffset.y,
      scale: this.cameraScale,
      sceneWidth: this.sceneWidth,
      sceneHeight: this.sceneHeight,
      viewportWidth: this.width,
      viewportHeight: this.height,
    };
  }

  public setCameraPosition(worldX: number, worldY: number): void {
    this.cameraOffset.x = this.width / 2 - worldX * this.cameraScale;
    this.cameraOffset.y = this.height / 2 - worldY * this.cameraScale;
    this.clampCamera();
    this.applyCameraTransform();
  }

  public zoomBy(factor: number): void {
    this.cameraTransition = null;
    const worldX = (this.width / 2 - this.cameraOffset.x) / this.cameraScale;
    const worldY = (this.height / 2 - this.cameraOffset.y) / this.cameraScale;
    const fit = Math.min(this.width / this.sceneWidth, this.height / this.sceneHeight, 2.2);
    this.cameraScale = Math.min(2.2, Math.max(fit * 0.8, this.cameraScale * factor));
    this.setCameraPosition(worldX, worldY);
  }

  public focusOnAgent(agentId: string): void {
    const state = this.agentRenderStates.get(agentId);
    if (!state) return;
    const from = { x: this.cameraOffset.x, y: this.cameraOffset.y, scale: this.cameraScale };
    this.cameraScale = Math.min(2.2, Math.max(this.cameraScale * 1.3, 1.35));
    this.setCameraPosition(state.currentX, state.currentY);
    if (!this.reducedMotion) {
      this.cameraTransition = { ...from, toX: this.cameraOffset.x, toY: this.cameraOffset.y, toScale: this.cameraScale, elapsed: 0 };
      this.cameraOffset = { x: from.x, y: from.y };
      this.cameraScale = from.scale;
      this.applyCameraTransform();
    }
  }

  private setupInteractions(): void {
    const onMouseDown = (e: MouseEvent) => {
      this.cameraTransition = null;
      if (e.button === 0) {
        this.isDragging = true;
        this.dragStart = {
          x: e.clientX - this.cameraOffset.x,
          y: e.clientY - this.cameraOffset.y,
        };
      }
    };

    const onMouseMove = (e: MouseEvent) => {
      if (this.isDragging) {
        this.cameraOffset.x = e.clientX - this.dragStart.x;
        this.cameraOffset.y = e.clientY - this.dragStart.y;
        this.clampCamera();
        this.applyCameraTransform();
      }
    };

    const onMouseUp = () => {
      this.isDragging = false;
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      this.cameraTransition = null;
      const zoomFactor = e.deltaY < 0 ? 1.08 : 0.92;
      const newScale = Math.min(
        Math.max(this.cameraScale * zoomFactor, 0.75),
        2.2,
      );

      const rect = this.canvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      this.cameraOffset.x =
        mouseX - (mouseX - this.cameraOffset.x) * (newScale / this.cameraScale);
      this.cameraOffset.y =
        mouseY - (mouseY - this.cameraOffset.y) * (newScale / this.cameraScale);
      this.cameraScale = newScale;

      this.clampCamera();
      this.applyCameraTransform();
    };

    this.canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    this.canvas.addEventListener("wheel", onWheel, { passive: false });
    this.interactionCleanup = () => {
      this.canvas.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      this.canvas.removeEventListener("wheel", onWheel);
    };
  }

  /**
   * Deterministically synchronizes logical agent states from React.
   * Completely avoids mutating incoming state objects!
   */
  public updateAgents(
    agents: AgentVisualStateMap,
    selectedAgentId?: string | null,
    isApprovalPending?: boolean,
  ): void {
    this.selectedAgentId = selectedAgentId ?? null;
    this.isApprovalPending = isApprovalPending ?? false;

    // Reconcile each agent
    for (const [id, agent] of Object.entries(agents)) {
      let renderState = this.agentRenderStates.get(id);

      if (!renderState) {
        // Initialize new agent render state
        const initialX = agent.currentPosition?.x ?? agent.targetPosition.x;
        const initialY = agent.currentPosition?.y ?? agent.targetPosition.y;
        renderState = {
          currentX: initialX,
          currentY: initialY,
          targetDestination: { ...agent.targetPosition },
          waypoints: [],
          facing: "down",
          isWalking: false,
          role: agent.role,
          status: agent.status,
          displayName: agent.displayName,
          enabled: agent.enabled,
          bubbleText: agent.bubbleText,
          bubbleType: agent.bubbleType,
        };
        this.agentRenderStates.set(id, renderState);
      } else {
        // Update logical metadata
        renderState.role = agent.role;
        renderState.status = agent.status;
        renderState.displayName = agent.displayName;
        renderState.enabled = agent.enabled;
        renderState.bubbleText = agent.bubbleText;
        renderState.bubbleType = agent.bubbleType;

        // Check if destination changed significantly (> 5 pixels)
        const destDist = Math.hypot(
          agent.targetPosition.x - renderState.targetDestination.x,
          agent.targetPosition.y - renderState.targetDestination.y,
        );

        if (destDist > 5) {
          renderState.targetDestination = { ...agent.targetPosition };
          // Calculate collision-free route through waypoint graph
          const path = this.waypointGraph.findPath(
            { x: renderState.currentX, y: renderState.currentY },
            renderState.targetDestination,
          );
          renderState.waypoints = path;
          renderState.isWalking = path.length > 0;
        }
      }
    }

    // Remove any destroyed agents
    for (const id of this.agentRenderStates.keys()) {
      if (!agents[id]) {
        this.agentRenderStates.delete(id);
        const spriteData = this.agentSprites.get(id);
        if (spriteData) {
          this.characterLayer.removeChild(spriteData.container);
          spriteData.container.destroy({ children: true });
          this.agentSprites.delete(id);
        }
      }
    }
  }

  private stepMovement(): void {
    const dt = this.app?.ticker?.deltaTime ?? 1.0;
    const walkingSpeed = 2.4 * dt; // Frame-rate independent pixel step

    for (const state of this.agentRenderStates.values()) {
      if (state.waypoints.length > 0) {
        const nextWp = state.waypoints[0];
        const dx = nextWp.x - state.currentX;
        const dy = nextWp.y - state.currentY;
        const dist = Math.hypot(dx, dy);

        if (dist <= walkingSpeed) {
          state.currentX = nextWp.x;
          state.currentY = nextWp.y;
          state.waypoints.shift();
          if (state.waypoints.length === 0) {
            state.isWalking = false;
          }
        } else {
          state.currentX += (dx / dist) * walkingSpeed;
          state.currentY += (dy / dist) * walkingSpeed;
          state.isWalking = true;

          // Determine facing orientation
          if (Math.abs(dx) > Math.abs(dy)) {
            state.facing = dx > 0 ? "right" : "left";
          } else {
            state.facing = dy > 0 ? "down" : "up";
          }
        }
      }
    }
  }

  private renderAgents(): void {
    const reportedPositions: Record<string, { x: number; y: number }> = {};

    for (const [id, state] of this.agentRenderStates.entries()) {
      reportedPositions[id] = { x: state.currentX, y: state.currentY };
      let spriteData = this.agentSprites.get(id);

      if (!spriteData) {
        const container = new Container();
        container.eventMode = "static";
        container.hitArea = new Rectangle(-30, -95, 60, 100);
        container.cursor = "pointer";

        container.on("pointerdown", (e) => {
          e.stopPropagation();
          if (this.onSelectAgent) {
            this.onSelectAgent(id);
          }
        });

        // Selection highlight ring
        const selectionRing = new Graphics();
        container.addChild(selectionRing);

        // Character Sprite
        const texture = SpriteGenerator.getAgentTexture(state.role, 0);
        const sprite = new Sprite(texture);
        sprite.anchor.set(0.5, 0.94);
        sprite.scale.set(texture.width > 100 ? 0.105 : 1.2);
        container.addChild(sprite);

        // Status Pill Container
        const pillContainer = new Container();
        const pillBg = new Graphics();
        const pillDot = new Graphics();
        pillDot.circle(0, 0, 3);
        pillDot.fill({ color: 0x22c55e });

        const pillText = new Text({
          text: state.displayName,
          style: new TextStyle({
            fontFamily: "Inter, -apple-system, sans-serif",
            fontSize: 13,
            fontWeight: "700",
            fill: 0x272722,
          }),
        });
        pillText.anchor.set(0, 0.5);

        pillContainer.addChild(pillBg);
        pillContainer.addChild(pillDot);
        pillContainer.addChild(pillText);
        container.addChild(pillContainer);

        // Speech / Action Bubble Container
        const bubbleContainer = new Container();
        const bubbleBg = new Graphics();
        const bubbleText = new Text({
          text: "",
          style: new TextStyle({
            fontFamily: "Inter, -apple-system, sans-serif",
            fontSize: 13,
            fontWeight: "600",
            wordWrap: true,
            wordWrapWidth: 180,
            fill: 0x272722,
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
        this.agentSprites.set(id, spriteData);
      }

      // Position container in world coordinates
      spriteData.container.position.set(
        Math.round(state.currentX),
        Math.round(state.currentY),
      );

      // Depth sorting by Y
      spriteData.container.zIndex = Math.round(state.currentY);

      // Facing horizontal flip
      const scaleMagnitude = spriteData.sprite.texture.width > 100 ? 0.105 : 1.2;
      spriteData.sprite.scale.x =
        state.facing === "left" ? -scaleMagnitude : scaleMagnitude;

      // Frame selection
      let frameIndex = 0;
      if (state.isWalking) {
        // Walk cycle with leg & arm stride (frames 6 and 7)
        frameIndex = Math.floor(this.animTick / 8) % 2 === 0 ? 6 : 7;
      } else if (state.status === "ACTIVE") {
        // Active working typing keystroke cycle (frames 2 and 3)
        frameIndex = Math.floor(this.animTick / 14) % 2 === 0 ? 2 : 3;
      } else if (state.status === "WAITING_FOR_APPROVAL") {
        frameIndex = 4;
      } else if (state.status === "ERROR") {
        frameIndex = 5;
      } else {
        frameIndex =
          !this.reducedMotion && Math.floor(this.animTick / 30) % 2 === 0
            ? 1
            : 0;
      }
      spriteData.sprite.texture = SpriteGenerator.getAgentTexture(
        state.role,
        frameIndex,
      );

      // Selection ring
      const isSelected = this.selectedAgentId === id;
      spriteData.selectionRing.clear();
      if (isSelected) {
        spriteData.selectionRing.ellipse(0, 0, 18, 8);
        spriteData.selectionRing.stroke({ width: 2, color: 0x2458df });
        spriteData.selectionRing.fill({ color: 0x2458df, alpha: 0.28 });
      }

      // Status Pill Positioning
      spriteData.pillText.text = state.displayName;
      const pillW = spriteData.pillText.width + 24;
      const pillH = 24;
      spriteData.pillContainer.visible = false;
      spriteData.pillContainer.position.set(0, -60);

      spriteData.pillBg.clear();
      spriteData.pillBg.roundRect(
        -pillW / 2,
        -pillH / 2,
        pillW,
        pillH,
        pillH / 2,
      );
      spriteData.pillBg.fill({ color: 0xf5f1df, alpha: 0.98 });
      spriteData.pillBg.stroke({
        width: 1,
        color: isSelected ? 0x2458df : 0x272722,
      });

      let dotColor = 0x8c8b80;
      if (state.status === "ACTIVE") dotColor = 0x38bdf8;
      else if (state.status === "WAITING_FOR_APPROVAL") dotColor = 0xf59e0b;
      else if (state.status === "ERROR") dotColor = 0xef4444;
      else if (!state.enabled || state.status === "NOT_ACTIVATED")
        dotColor = 0x64748b;

      spriteData.pillDot.clear();
      spriteData.pillDot.circle(-pillW / 2 + 8, 0, 3);
      spriteData.pillDot.fill({ color: dotColor });
      spriteData.pillText.position.set(-pillW / 2 + 15, 0);

      // Bubble Display: avoid overlapping central approval banner
      const suppressForApproval =
        this.isApprovalPending && state.status === "WAITING_FOR_APPROVAL";
      if (isSelected && state.bubbleText && state.status !== "IDLE" && !suppressForApproval) {
        spriteData.bubbleContainer.visible = false;
        spriteData.bubbleText.text = state.bubbleText;

        const bW = spriteData.bubbleText.width + 16;
        const bH = spriteData.bubbleText.height + 8;

        spriteData.bubbleBg.clear();
        let bgCol = 0xf5f1df;
        let borderCol = 0x272722;

        if (state.bubbleType === "working") {
          bgCol = 0xd0eddf;
          borderCol = 0x10b981;
        } else if (state.bubbleType === "waiting") {
          bgCol = 0xede16a;
          borderCol = 0xf59e0b;
        }

        spriteData.bubbleBg.roundRect(-bW / 2, -bH / 2, bW, bH, 6);
        spriteData.bubbleBg.fill({ color: bgCol, alpha: 0.96 });
        spriteData.bubbleBg.stroke({ width: 1.5, color: borderCol });

        spriteData.bubbleContainer.position.set(0, -100);
        spriteData.bubbleText.anchor.set(0.5, 0.5);
        spriteData.bubbleText.position.set(0, 0);
      } else {
        spriteData.bubbleContainer.visible = false;
      }
    }

    const anyWalking = Array.from(this.agentRenderStates.values()).some(
      (s) => s.isWalking,
    );
    if (
      this.onAgentPositionsChange &&
      Object.keys(reportedPositions).length > 0 &&
      ((anyWalking && this.animTick - this.lastReportedTick >= 3) ||
        (!anyWalking && this.hadWalkingAgents) ||
        this.lastReportedTick === 0)
    ) {
      this.lastReportedTick = this.animTick;
      this.onAgentPositionsChange(reportedPositions);
    }
    this.hadWalkingAgents = anyWalking;
  }

  private update(): void {
    this.animTick++;
    const camera = this.cameraTransition;
    if (camera) {
      camera.elapsed += this.app?.ticker.deltaMS ?? 16.7;
      const t = this.reducedMotion ? 1 : Math.min(1, camera.elapsed / 280);
      const ease = 1 - Math.pow(1 - t, 3);
      this.cameraOffset.x = camera.x + (camera.toX - camera.x) * ease;
      this.cameraOffset.y = camera.y + (camera.toY - camera.y) * ease;
      this.cameraScale = camera.scale + (camera.toScale - camera.scale) * ease;
      this.clampCamera();
      this.applyCameraTransform();
      if (t === 1) this.cameraTransition = null;
    }

    // Central approval banner pulse
    this.updateTableApprovalBubble();

    // Step internal movement along waypoints
    this.stepMovement();

    // Render agents onto canvas
    this.renderAgents();
  }

  public resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
    if (this.app?.renderer) {
      this.app.renderer.resize(width, height);
      this.centerCamera();
    }
  }

  public setReducedMotion(reduced: boolean): void {
    this.reducedMotion = reduced;
  }

  public destroy(): void {
    this.isDestroyed = true;
    this.interactionCleanup?.();
    if (this.app?.renderer) {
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
    this.agentRenderStates.clear();
  }
}
