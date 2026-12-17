import { Node3D } from 'draum';
import { LlmClient } from './ai/llm-client.js';
import { MockLlm } from './ai/mock-llm.js';
import { InferenceQueue } from './ai/inference-queue.js';
import { Observatory } from './ai/observatory.js';
import { SocialBoard } from './ai/social.js';
import { NavGrid } from './ai/nav-grid.js';
import { GridBuilder, dynamicBodies, gridTuning } from './ai/grid-builder.js';
import { NpcViewCamera } from './ai/camera-capture.js';
import { config, PROVIDER } from './ai/config.js';

/**
 * Brain: the single owner of the shared AI systems — the LLM client, the bounded
 * inference queue and the Observatory event log. Every NPC, the dialogue UI and
 * the Observatory overlay reach these through `tree.find('Brain')`, so there is
 * one inference pipeline for the whole district (one generation at a time, player
 * requests first) and one event timeline.
 *
 * Mock mode (deterministic test responses) is on when localStorage carries
 * `plasmaMockLlm=1` (playtests set it via the test's `storage`), or when a test
 * flips `mock` at runtime. The provider name is always shown so a mock is never
 * mistaken for the real Qwen4 model.
 */
export class Brain extends Node3D {
  ready() {
    this.mock = new MockLlm();
    this.client = new LlmClient(this.mock);
    this.queue = new InferenceQueue(this.client);
    this.observatory = new Observatory();
    this.socialBoard = new SocialBoard(); // NPC-to-NPC pair cooldowns + district cap
    this.queue.setClock(() => this.tree.time);

    // Iteration 6: the geometry-aware navigation grid. Built staggered from the
    // real collision physics (raycasts); until it is done, navigation falls
    // back to the hand-authored waypoint graph (config.navigation.mode).
    const nav = config.navigation || {};
    this.navGrid = new NavGrid({ cell: nav.cell, stepTol: nav.stepTol });
    this._gridBuilder = new GridBuilder(this.navGrid, () => this.tree.physics);
    this._dynT = 0;

    // mock mode from storage (tests) or a runtime flag
    let wantMock = false;
    try {
      wantMock = globalThis.localStorage?.getItem('plasmaMockLlm') === '1';
    } catch {
      /* no storage */
    }
    if (wantMock) this.client.setMock(true);

    this._healthT = 0;
    this._checkHealth();
    this.observatory.record({ category: 'system', source: 'observation', message: `Brain online; provider ${this.providerName}` });
  }

  get providerName() {
    return this.client.providerName;
  }

  get model() {
    return this.client.model;
  }

  /** Force mock on/off at runtime (tests, or a debug toggle). */
  setMock(on) {
    this.client.setMock(on);
    this.observatory.record({ category: 'system', source: 'observation', message: `provider set to ${this.providerName}` });
  }

  /**
   * Capture an NPC's own first-person view (Iteration 6, package G): one shared
   * offscreen camera for the district, used on demand — never continuously.
   * Returns a PNG data URL, or null when rendering/capture is unavailable.
   */
  captureView(npc) {
    const v = config.view || {};
    if (v.enabled === false) return null;
    if (!this._viewCam) this._viewCam = new NpcViewCamera(this.tree, { size: v.size, fov: v.fov });
    return this._viewCam.capture(npc);
  }

  _checkHealth() {
    // mock mode never touches the network: the provider is 'mock' by definition
    if (this.client.useMock) {
      this.client.providerName = 'mock';
      return;
    }
    this.client
      .health()
      .then(() => {
        this.observatory.record({
          category: 'system',
          source: 'observation',
          message: `backend ${this.providerName}${this.client.model ? ` model ${this.client.model}` : ''}${this.client.lastError ? ` (${this.client.lastError})` : ''}`,
        });
      })
      .catch(() => {});
  }

  process(dt) {
    // player-first scheduling (Iteration 6): while ANY citizen is in a player
    // conversation, nonessential inference is suspended (queue gates P3-P5).
    let playerConvo = false;
    for (const n of this.tree.getNodesInGroup('npc')) {
      if (n.convo && n.convo.active) {
        playerConvo = true;
        break;
      }
    }
    this.queue.setPlayerConvoActive(playerConvo);
    this.queue.pump(); // start the next queued generation when the slot is free

    // navigation grid: staggered build, then a dynamic-obstacle cadence
    if (!this.navGrid.built) {
      const r = this._gridBuilder.tick(gridTuning().buildBudget);
      if (r.done) {
        this.observatory.record({
          category: 'system',
          source: 'observation',
          message: `navigation grid built from collision geometry (${this.navGrid.cols}×${this.navGrid.rows} columns, ${this._gridBuilder.queries} physics queries)`,
        });
      }
    } else if (gridTuning().dynamicObstacles) {
      this._dynT += dt;
      if (this._dynT >= gridTuning().dynamicRefreshS) {
        this._dynT = 0;
        this._gridBuilder.refreshDynamic(dynamicBodies(this.tree));
      }
    }

    this._healthT += dt;
    if (this._healthT >= config.healthIntervalS) {
      this._healthT = 0;
      this._checkHealth();
    }
    this.observatory.tick(this.tree.time);
  }
}