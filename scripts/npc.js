import { CharacterBody3D } from 'draum';
import { getProfile } from './ai/npc-profiles.js';
import { Memory } from './ai/memory.js';
import { parseEnglishDirective, parseHungarianDirective, reconcileDirective } from './ai/directives.js';
import { Navigator } from './ai/navigator.js';
import { buildObservation, currentLocation, compass } from './ai/perception.js';
import { stepNeeds, decideActivity, commitmentYields } from './ai/utility.js';
import { buildMessages, greetingPrompt } from './ai/prompt.js';
import { classifyTurn, resolveProfile } from './ai/profiles.js';
import { shouldInitiate, evaluateInvitation, buildSocialMessages, partnerSummary, socialGreetingPrompt, socialReplyPrompt, socialAskPrompt } from './ai/social.js';
import { splitSentences } from './voice/sentence-split.js';
import { extractJson, validateProposal, extractPartialSpeech, salvageSpeech } from './ai/llm-contract.js';
import { validateShape, validateSemantics, findConflict, ACTION_TYPES } from './ai/actions.js';
import { WALK_STOPS, reachedTogether, getLocation, resolveLocation, nearbyLocations } from './ai/locations.js';
import { nearestWaypoint, planWaypointRoute } from './ai/nav-graph.js';
import { hourAt, clockText, inShiftHours } from './ai/clock.js';
import { config } from './ai/config.js';

/**
 * An embodied plasma citizen. Eight layers, kept apart:
 *  1 embodiment (CharacterBody3D + plasma mesh)   2 perception (ai/perception)
 *  3 internal state (needs, memory)               4 utility decisions (ai/utility, no LLM)
 *  5 LLM reasoning (ai/prompt + Brain queue)      6 action validation (ai/actions + contract)
 *  7 physical execution (navigator + moveAndSlide) 8 feedback (observatory + visuals)
 * The model only ever PROPOSES; this node validates and executes, and reports an
 * action successful only when it physically completes.
 */
export class PlasmaNPC extends CharacterBody3D {
  profileId = 'ash';
  speed = 2.3;
  radius = 5;
  followDistance = 2.4;
  chargeTime = 6;
  chargeReach = 1.8; // metres from a post that count as "beside it" for charging
  decisionInterval = 0.6;
  perceiveInterval = 0.5;
  talkRange = 4.5;

  ready() {
    this.walkStops = [];
    this.profile = getProfile(this.profileId);
    this.needs = { ...this.profile.initial };
    this.memory = new Memory(null, this.profile.id);
    // Iteration 6 individual knowledge: who they are tells them where they know
    // (home turf counts as visited); everything else must be observed, told or asked.
    for (const id of this.profile.initialKnowledge || []) {
      const l = getLocation(id);
      this.memory.knowPlace(id, l ? l.pos : null, 0, 'initial');
      const e = this.memory.recall(id);
      if (e) e.visits = 1;
    }
    // Iteration 6: routes come from the geometry-derived grid when it is built
    // (config.navigation.mode), else from the hand-authored waypoint graph.
    this.navigator = new Navigator(0.9, (from, to) => this._planRoute(from, to));

    this.mode = 'idle'; // idle|wander|navigate|follow|charge|rest|wait|conversation
    this.currentActivity = this.profile.role;
    this.currentGoal = this.profile.goals[0] || '';
    this.home = this.position.clone();
    this.facing = 0;

    this._brain = null;
    this._ensureBrain();
    this._mesh = this.getNodeOrNull('Plasma');
    this._light = this._findLight();
    this._baseLightEnergy = this._light ? this._light.energy : 5;
    this._baseLightColor = this._light ? this._light.color : null;

    this._obstacles = [];
    this._nextThink = 1.5 + this._stagger(); // settle and wander briefly before the first utility decision
    this._nextPerceive = 0;
    this._nextSnapshot = 0;
    this._nextBackground = 30 + this._stagger() * 4; // grace period, then rare
    this._observation = null;
    this._plan = null; // { activity, targetLocationId, reason }
    this._commitment = null; // { kind, target, actionType } — an accepted player request
    this._currentAction = null; // the action being physically carried out
    this._pendingActivity = null; // activity to settle into on arrival
    this._chargeStation = null;
    this._chargeT = 0;
    this._waitT = 0;
    this._restT = 0;
    this._failFlash = 0;
    this._wanderTarget = null;
    this._wanderTimer = 0;
    this._followStuck = 0;
    this._lastObstacleNote = -10;

    this.convo = {
      active: false,
      streaming: false,
      pending: false,
      streamRaw: '',
      finalSpeech: '',
      handle: null,
      lastError: null,
      turnCount: 0,
      epoch: 0,             // conversation turn epoch: stale audio/response guard
      spokenSentences: 0,   // sentences already handed to TTS from the stream
      streamId: null,       // the active voice stream of this response
      requestedAt: null,    // game time the current turn was submitted (stall watchdog)
      tokenAt: null,        // game time of the current turn's last token
      _stallWarned: false,
    };

    // NPC-to-NPC conversation state (Iteration 5). `active` means this citizen
    // is walking to or holding a conversation with another citizen.
    this.social = {
      active: false,
      phase: null, // 'approach' | 'talking'
      partner: null,
      turns: 0, // statements THIS participant sent in the conversation
      reason: '',
      startedAt: 0,
      lastStatement: '',
    };
    this._socialPartners = []; // ids of recent conversation partners (greeting de-dup)
    this._nextSocialThink = 2 + this._stagger() * 3;
    this._voiceCache = undefined; // lazily resolved: tree.find('Voice')
    this._socialHandle = null; // in-flight social turn handle
    this._inviteResponse = null; // my answer to someone's approach { from, accept, reason, t }

    this._state = 'idle'; // visual state: idle|selected|thinking|executing|following|charging|failed
    this._record('system', 'observation', `${this.profile.name} (${this.profile.role}) is in the district`);
    this._publishState();
  }

  exitTree() {
    if (this._brain) this._brain.queue.cancelNpc(this.profile.id);
  }

  // ---- shared systems ------------------------------------------------------

  _ensureBrain() {
    if (!this._brain) this._brain = this.tree.find('Brain');
    return this._brain;
  }

  /** The shared voice system (may be absent in headless/text-only runs). */
  _voice() {
    if (this._voiceCache === undefined) this._voiceCache = this.tree.find('Voice') || false;
    return this._voiceCache || null;
  }

  _findLight() {
    let found = null;
    const walk = (n) => {
      if (found) return;
      for (const c of n.getChildren ? n.getChildren() : []) {
        if (c.energy !== undefined && c.color !== undefined) {
          found = c;
          return;
        }
        walk(c);
      }
    };
    walk(this);
    return found;
  }

  _stagger() {
    let h = 0;
    for (const ch of this.profile.id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return (h % 1000) / 1000;
  }

  _record(category, source, message, outcome = 'n/a') {
    const b = this._ensureBrain();
    if (b) b.observatory.record({ npcId: this.profile.id, category, source, message, outcome });
  }

  // ---- perception (Iteration 6: an individual perspective) --------------------

  /**
   * Gather THIS citizen's own perspective: field of view, range, floor, line of
   * sight (ray budget, nearest first, staggered with the perceive cadence) and
   * proximity sense for the unverified. Movement is tracked between sightings.
   * Physical collision sensing (_noteObstacles) stays a separate system: an NPC
   * that bumps into something knows it is solid, not what it is.
   */
  _perceive() {
    const P = config.perception || {};
    const fovHalf = ((((P.fovDeg != null ? P.fovDeg : 120) * Math.PI) / 180) / 2);
    const range = P.range != null ? P.range : 30;
    const prox = P.proximitySense != null ? P.proximitySense : 6;
    const floorY = P.sameFloorY != null ? P.sameFloorY : 3;
    const budget = P.rayBudget != null ? P.rayBudget : 8;
    const moveDelta = P.movingDelta != null ? P.movingDelta : 0.5;
    const t = this.tree.time;
    const ph = this.tree.physics;
    const eyeY = this.position.y + 0.4;

    const candidates = [];
    const consider = (id, name, node) => {
      const dx = node.position.x - this.position.x;
      const dz = node.position.z - this.position.z;
      const d = Math.hypot(dx, dz);
      if (d > range) return;
      if (Math.abs(node.position.y - this.position.y) > floorY) return; // another floor
      const inFov = Math.abs(angDiff(Math.atan2(dx, dz), this.facing)) <= fovHalf;
      if (!inFov && d > prox) return; // behind and far: not perceived at all
      candidates.push({ id, name, node, d, dx, dz, inFov });
    };
    for (const n of this.tree.getNodesInGroup('npc')) {
      if (n !== this) consider(n.profileId, n.profile.name, n);
    }
    const player = this.tree.find('Player');
    if (player) consider('Player', 'the player', player);
    candidates.sort((a, b) => a.d - b.d);

    let rays = 0;
    const sighted = [];
    const sensed = [];
    let playerRec = null;
    for (const c of candidates) {
      let verified = false;
      if (c.inFov) {
        if (ph && ph.raycast && rays < budget) {
          rays++;
          const hit = ph.raycast([this.position.x, eyeY, this.position.z], [c.node.position.x, c.node.position.y + 0.8, c.node.position.z], { mask: 1 });
          verified = !hit; // a world collider in between occludes
        } else {
          verified = c.d <= prox; // ray budget spent: proximity sense only
        }
      }
      const moving = this._trackMovement(c.id, c.node.position, t, moveDelta);
      const rec = { id: c.id, name: c.name, distance: c.d, direction: compass(c.dx, c.dz), moving };
      if (c.id === 'Player') {
        playerRec = { distance: round1(c.d), direction: rec.direction, nearby: c.d <= prox, inSight: verified, moving };
        continue;
      }
      if (verified) sighted.push({ ...rec, distance: round1(c.d) });
      else sensed.push({ ...rec, distance: round1(c.d) });
    }

    const city = this.tree.find('City');
    const obs = buildObservation({
      self: { id: this.profile.id, name: this.profile.name, pos: { x: this.position.x, y: this.position.y, z: this.position.z }, facing: this.facing },
      sighted,
      sensed,
      player: playerRec,
      time: city && city.night === false ? 'day' : 'night',
      hour: null,
      activity: this.currentActivity,
      goal: this.currentGoal,
      needs: this.needs,
      obstacles: this._obstacles,
      outcomes: this.memory.actions.slice(-3).map((a) => `${a.type} ${a.outcome}`),
      knownPlaces: this.memory.knownPlaceIds(),
    });
    this._observation = obs;
    this._here = currentLocation(this.position);

    // places within perception range become OBSERVED knowledge (throttled per
    // place: perception runs twice a second, knowledge must not). A place on
    // ANOTHER FLOOR is not observed from here, however close it is in plan —
    // the café roof is not "seen" from the street below it.
    const placeR = P.placeRadius != null ? P.placeRadius : 16;
    for (const l of nearbyLocations(this.position, placeR)) {
      if (Math.abs((l.pos[1] || 0) - this.position.y) > floorY) continue;
      const cur = this.memory.recall(l.id);
      if (!cur || t - (cur.lastSeen || 0) > 10) this.memory.knowPlace(l.id, l.pos, t, 'observed');
    }
  }

  /** Movement between sightings: did this body move since it was last tracked? */
  _trackMovement(id, pos, t, delta) {
    if (!this._seenLog) this._seenLog = new Map();
    const log = this._seenLog;
    const prev = log.get(id);
    let moving = false;
    if (prev && t - prev.t < 3 && Math.hypot(pos.x - prev.x, pos.z - prev.z) > delta) moving = true;
    log.set(id, { x: pos.x, z: pos.z, t });
    if (log.size > 24) {
      for (const k of log.keys()) {
        log.delete(k);
        if (log.size <= 16) break;
      }
    }
    return moving;
  }

  /** Remember what we just bumped into (throttled), for perception. */
  _noteObstacles() {
    const count = this.getSlideCollisionCount();
    if (!count) return;
    if (Math.hypot(this.velocity.x, this.velocity.z) < 0.3) return; // not actually pressing into it
    const t = this.tree.time;
    if (t - this._lastObstacleNote < 1.2) return;
    this._lastObstacleNote = t;
    const c = this.getSlideCollision(0);
    let what = 'something solid';
    if (c && c.collider && c.collider.name) what = c.collider.name;
    else if (c && c.normal) {
      const nx = -c.normal.x;
      const nz = -c.normal.z;
      const ns = nz < -0.5 ? 'north' : nz > 0.5 ? 'south' : '';
      const ew = nx > 0.5 ? 'east' : nx < -0.5 ? 'west' : '';
      what = `something to the ${ns && ew ? ns + '-' + ew : ns || ew || 'side'}`;
    }
    this._obstacles.push(what);
    if (this._obstacles.length > 3) this._obstacles.shift();
  }

  // ---- main loops ----------------------------------------------------------

  physicsProcess(dt) {
    this._ensureBrain();
    let vx = 0;
    let vz = 0;
    if (this.hailing && !this._commitment && !this.social.active) {
      const p = this.tree.find('Player')?.position;
      if (p) this.facing = Math.atan2(p.x - this.position.x, p.z - this.position.z);
    } else if (this.mode === 'navigate') {
      const r = this._currentAction?.type === 'approach_player'
        ? this._trackPlayer(dt, true)
        : this.navigator.update(dt, this.position, this.speed);
      vx = r.vx;
      vz = r.vz;
      this._onNavStatus(r.status);
    } else if (this.mode === 'follow') {
      const s = this._trackPlayer(dt, false);
      vx = s.vx;
      vz = s.vz;
    } else if (this.mode === 'wander' || this.mode === 'idle') {
      const s = this._wanderSteer(dt);
      vx = s.vx;
      vz = s.vz;
    }
    this.velocity.x = vx;
    this.velocity.z = vz;
    // face where it walks (Iteration 6: the field of view follows the body —
    // perception is a perspective, and the perspective turns with the NPC)
    const sp = Math.hypot(vx, vz);
    if (sp > 0.15) this.facing = Math.atan2(vx, vz);
    // Godot-style gravity (same pattern as the player script): accumulate ONLY
    // while airborne. Unconditional accumulation left a grounded downward
    // velocity component, and after a long standstill (e.g. a conversation) the
    // character controller rejected the whole down+horizontal translation —
    // the NPC froze mid-route and honestly reported "could not reach".
    if (this.isOnFloor()) {
      this.velocity.y = Math.min(this.velocity.y, 0);
    } else {
      this.velocity.y += this.tree.gravity * dt;
    }
    this.moveAndSlide();
    this._noteObstacles();
  }

  process(dt) {
    const b = this._ensureBrain();
    if (!b) return;
    const t = this.tree.time;
    this.memory.tick(t);

    // INVARIANT: occupying a charging post requires charge mode. If anything moved
    // us out of charging (a new order, a conversation, autonomy) the post is
    // released here rather than left occupied by an NPC that walked away.
    if (this._chargeStation && this.mode !== 'charge') this._endCharge('interrupted');

    // perception (throttled)
    if (t >= this._nextPerceive) {
      this._nextPerceive = t + this.perceiveInterval;
      this._perceive();
    }

    // needs drift
    const player = this.tree.find('Player');
    // in a conversation the citizen faces the player (the perspective follows
    // the interaction — Iteration 6 individual perception)
    if (this.convo.active && player) {
      const want = Math.atan2(player.position.x - this.position.x, player.position.z - this.position.z);
      const d = angDiff(want, this.facing);
      if (Math.abs(d) > 0.05) this.facing += d * Math.min(1, dt * 5);
    }
    const playerNear = player ? Math.hypot(player.position.x - this.position.x, player.position.z - this.position.z) < 6 : false;
    const crowded = this._observation ? this._observation.data.nearbyNpcs.length > 1 : false;
    stepNeeds(this.needs, dt, {
      walking: this.mode === 'navigate' || this.mode === 'follow' || this.mode === 'wander',
      resting: this.mode === 'rest',
      charging: this.mode === 'charge',
      socializing: this.convo.active || this.social.active,
      crowded,
      playerNearby: playerNear,
    });

    // mode progress (charge / rest / wait)
    this._tickMode(dt, b);
    if (player && this.mode === 'follow' && this._commitment?.kind === 'follow') {
      this._visitTogether(player.position, t);
    }

    // utility decisions (staggered), yielding to commitments and conversation
    if (!this.hailing && !this.convo.active && !this.social.active && t >= this._nextThink) {
      this._nextThink = t + this.decisionInterval + this._stagger() * 0.2;
      this._utilityDecide(player, playerNear);
    }

    // social conversation progress (Iteration 5): approach arrival + turn pacing
    if (this.social.active) this._tickSocial(dt, t);

    // streaming TTS: speak complete sentences as the validated speech streams
    // in — do not wait for the whole reply before synthesis starts
    if (this.convo.streaming && this.convo.streamRaw) this._pumpStreamingSpeech();

    // stall watchdog (Iteration 5.1): a conversation turn with no tokens for
    // too long is cancelled honestly — the conversation stays usable
    if (this.convo.active && this.convo.pending) this._checkStall(t);

    // rare background reasoning (never every tick; player conversations outrank it)
    if (config.backgroundEnabled && !this.convo.active && !this.social.active && !this._commitment && (this.mode === 'idle' || this.mode === 'wander') && t >= this._nextBackground) {
      this._nextBackground = t + config.backgroundCooldownS;
      this._backgroundReason();
    }

    // visuals + label + observatory snapshot (throttled)
    this._updateVisuals(dt, t);
    if (t >= this._nextSnapshot) {
      this._nextSnapshot = t + 0.25;
      this._publishState();
    }
  }

  // ---- utility autonomy ----------------------------------------------------

  _utilityDecide(player, playerNear) {
    // Someone is walking up to talk to me: it is an INVITATION, judged by
    // evaluateInvitation (personality, needs, commitments) — never a mandatory
    // interruption, and never a reason to clear a commitment.
    const incoming = this._incomingApproach();
    if (incoming) {
      const resp = evaluateInvitation(this, incoming);
      this._inviteResponse = { from: incoming.profileId, accept: resp.accept, reason: resp.reason, t: this.tree.time };
      if (resp.accept) {
        // accepted: stop ROUTINE navigation and wait. Routine autonomy sets no
        // commitment, and anyone with one was already declined above — a player
        // commitment can never be touched here.
        if (this.mode === 'navigate') {
          this.navigator.cancel();
          this._currentAction = null;
          this._pendingActivity = null;
          this.mode = 'idle';
          this.currentActivity = `waiting for ${incoming.profile.name} to talk`;
        }
        return;
      }
      // declined: keep my own autonomy running; the initiator sees the response
      // on its next tick and gives up. Re-evaluated every decision tick, so a
      // rising social need can still turn it into an acceptance mid-approach.
    }
    // INVARIANT: routine autonomy never overwrites an active charge. Charging is a
    // committed physical activity that ends by completing or by an explicit order.
    if (this.mode === 'charge') return;
    // an active player commitment holds, unless a need turns critical
    if (this._commitment) {
      if (!commitmentYields(this.needs)) return;
      this._record('decision', 'belief', `${this.profile.name}'s ${this._commitment.kind} yields to a critical need`);
      this._clearCommitment(true);
    }
    if (this.mode === 'conversation' || this.mode === 'rest') return;

    // Iteration 5 social pre-check: a high social need with a compatible citizen
    // nearby initiates a conversation DIRECTLY — routine autonomy must not lock
    // the mode (navigate/explore/work) before the social decision gets its turn
    // (perception lag made the scored path race itself: by the time nearbyNpcs
    // knew about the partner, the NPC was already navigating somewhere else).
    const S = config.social;
    const t = this.tree.time;
    if (S.enabled && this.needs.social >= (S.initiateThreshold ?? 0.68) && t >= this._nextSocialThink) {
      this._nextSocialThink = t + (S.decideIntervalS ?? 2) + this._stagger() * 1.5;
      const init = this._trySocialInitiate();
      if (init.ok) {
        this._record('decision', 'belief', `chose to talk with ${init.target.profile.name} (${init.reason})`);
        this._startSocialApproach(init.target, init.reason);
        return;
      }
    }

    const nearbyNpcs = this._observation ? this._observation.data.nearbyNpcs : [];
    const now = this.tree.time;
    const knownPlaces = this.memory.knownPlaceIds();
    const reachableChargers = this.needs.energy >= 0.45 ? [] : this.tree.getNodesInGroup('charger')
      .filter((station) => knownPlaces.includes(station.chargerId))
      .filter((station) => !station.occupied && now >= (this._chargerBlockedUntil?.[station.chargerId] || 0))
      .filter((station) => {
        const loc = getLocation(station.chargerId);
        return loc && this._planRoute(this.position, loc.navNode).found;
      }).map((station) => station.chargerId);
    const dec = decideActivity(this.profile, this.needs, this.position, {
      currentLocation: this._here,
      onShift: this._onShift(),
      offShift: !this._onShift(),
      nearbyNpcs,
      playerNearby: playerNear,
      approachTarget: player ? player.profileId || 'Player' : null,
      idleBonus: this.mode === 'idle' ? 0.1 : 0,
      // Iteration 6: exploration and charging consider only places this
      // citizen knows (initial knowledge, observed, told or visited)
      knownPlaces,
      reachableChargers,
    });

    // social need won the scoring too: same deterministic initiation check
    if (dec.activity === 'socialize') {
      const init = this._trySocialInitiate();
      if (init.ok) {
        this._record('decision', 'belief', `chose to talk with ${init.target.profile.name} (${init.reason})`);
        this._startSocialApproach(init.target, init.reason);
        return;
      }
    }

    // Entering another landmark's radius can change the nearest exploration
    // target mid-walk. Finish this leg before choosing another curiosity.
    if (dec.activity === 'explore' && this.mode === 'navigate' && this._pendingActivity === 'explore') return;
    if (dec.activity === 'work' && this.currentActivity === 'working' && this._here === dec.target) return;
    // don't re-decide the same thing it is already doing
    if (dec.activity === this._plan?.activity && dec.target === this._plan?.target && this.mode !== 'idle') return;

    this._plan = { activity: dec.activity, target: dec.target, reason: dec.reason };
    this.currentGoal = dec.activity === 'explore' ? 'see something new' : dec.activity === 'work' ? 'tend to work' : dec.activity === 'rest' ? 'recover' : dec.activity === 'charge' ? 'recharge' : this.profile.goals[0] || '';
    this._record('decision', 'belief', `chose ${dec.activity}${dec.target ? ` → ${dec.target}` : ''} (${dec.reason})`);

    if (dec.target) {
      const loc = getLocation(dec.target);
      if (loc) this._startNavigation(loc.navNode, dec.target, null, dec.activity);
      else this._settleActivity(dec.activity, null);
    } else {
      this._settleActivity(dec.activity, null);
    }
  }

  _onShift() {
    const sh = this.profile.behavior.shiftHours;
    if (!sh) return false;
    // Iteration 6: a real district clock gates the schedule (hour-gated shifts).
    // With the clock off (tooling/tests), the old personality default stands.
    if (config.clock && config.clock.enabled) return inShiftHours(sh, this.tree.time);
    return this.profile.personality.diligence > 0.6;
  }

  /** One line of world-time truth for the prompt (empty when the clock is off). */
  _clockLine() {
    if (!config.clock || !config.clock.enabled) return '';
    const t = clockText(this.tree.time);
    const sh = this.profile.behavior.shiftHours;
    if (!sh) return `It is ${t} in the district.`;
    const on = this._onShift();
    const post =
      on && this.profile.workLocation
        ? ` (your post: ${getLocation(this.profile.workLocation)?.name || this.profile.workLocation})`
        : '';
    return `It is ${t} in the district. You are ${on ? 'ON SHIFT' : 'OFF SHIFT'}${post}. Speak like it: an off-shift citizen is not at their post, and "on shift" is not an empty phrase.`;
  }

  _settleActivity(activity, atLocation) {
    switch (activity) {
      case 'rest':
        this.mode = 'rest';
        this._restT = 0;
        this.currentActivity = 'resting';
        break;
      case 'charge':
        // handled by navigation to a charger; if no target, rest instead
        this.mode = 'rest';
        this._restT = 0;
        break;
      case 'work':
      case 'explore':
      case 'socialize':
      case 'idle':
      default:
        this.mode = 'idle';
        this.currentActivity = activity === 'work' ? 'working' : activity === 'explore' ? 'looking around' : this.profile.role;
        this._wanderTarget = null;
        break;
    }
  }

  // ---- navigation ----------------------------------------------------------

  _startNavigation(navNode, locationId, commitment, pendingActivity) {
    if (commitment) this._commitment = commitment;
    const status = this.navigator.setTarget(this.position, navNode);
    if (status === 'noroute') {
      if (pendingActivity === 'charge' && locationId) {
        this._chargerBlockedUntil ||= {};
        this._chargerBlockedUntil[locationId] = this.tree.time + 30;
      }
      this._record('movement', 'failure', `no route to ${locationId}`, 'failed');
      this._failFlash = 0.6;
      this.mode = 'idle';
      if (commitment) this._clearCommitment(true);
      return false;
    }
    if (status === 'arrived') {
      // already at the destination: settle into the activity (charging starts here)
      this._currentAction = null;
      if (pendingActivity === 'charge' && locationId) this._beginCharge(locationId);
      else {
        this._settleActivity(pendingActivity || 'idle', locationId);
        if (['navigate', 'approach'].includes(commitment?.kind)) this._clearCommitment(false);
      }
      return true;
    }
    this.mode = 'navigate';
    this._pendingActivity = pendingActivity || 'idle';
    this._currentAction = { type: commitment ? commitment.actionType : 'move_to', target: locationId, nav: true };
    this.currentActivity = `walking to ${getLocation(locationId)?.name || locationId}`;
    this._record('movement', 'plan', `heading to ${locationId}${commitment ? ` (${commitment.kind})` : ''}`, 'started');
    return true;
  }

  _onNavStatus(status) {
    if (status === 'arrived') {
      const act = this._currentAction;
      // a social approach that reached its waypoint: talk if close enough,
      // otherwise re-target the (possibly moved) partner
      if (this.social.active && this.social.phase === 'approach' && this._commitment && this._commitment.social) {
        this._currentAction = null;
        this._pendingActivity = null;
        this._maybeBeginSocial();
        return;
      }
      this._record('movement', 'execution', `arrived at ${act ? act.target : 'destination'}`, 'success');
      this.memory.addAction(act ? act.type : 'move_to', act ? act.target : null, 'success');
      // arriving somewhere is the strongest knowledge there is: a visit
      if (act && act.target && getLocation(act.target)) this.memory.visitPlace(act.target, this.tree.time);
      // settle into the activity: charging starts at the post, everything else
      // goes idle/rest at the new spot. _beginCharge / _settleActivity set the mode.
      if (this._pendingActivity === 'charge' && act && act.target) this._beginCharge(act.target);
      else this._settleActivity(this._pendingActivity || 'idle', act ? act.target : null);
      this._currentAction = null;
      this._pendingActivity = null;
      if (['navigate', 'approach'].includes(this._commitment?.kind)) this._clearCommitment(false);
    } else if (status === 'stuck' || status === 'noroute') {
      const act = this._currentAction;
      if (this.social.active && this._commitment && this._commitment.social) {
        const other = this.social.partner;
        this._record('movement', 'failure', `could not reach ${other ? other.profile.name : 'the partner'} (${status})`, 'failed');
        this.endSocialConversation('could not reach the partner');
        return;
      }
      if (this._pendingActivity === 'charge' && act?.target) {
        this._chargerBlockedUntil ||= {};
        this._chargerBlockedUntil[act.target] = this.tree.time + 30;
      }
      this._record('movement', 'failure', `could not reach ${act ? act.target : 'destination'} (${status})`, 'failed');
      this.memory.addAction(act ? act.type : 'move_to', act ? act.target : null, 'failed', status);
      this._failFlash = 0.6;
      this._currentAction = null;
      this._pendingActivity = null;
      if (this._commitment) this._clearCommitment(false);
      this.mode = 'idle';
      this.navigator.cancel();
    }
  }

  _visitTogether(playerPos, t) {
    for (const id of WALK_STOPS) {
      if (this.walkStops.includes(id) || !reachedTogether(id, playerPos, this.position)) continue;
      const place = getLocation(id);
      this.walkStops.push(id);
      this.memory.knowPlace(id, place.pos, t, 'observed');
      this.memory.visitPlace(id, t);
      this.memory.addObservation(`The player and I visited ${place.name} together.`);
      this.needs.stress = Math.max(0, this.needs.stress - 0.1);
      this._record('movement', 'observation', `shared walk: ${place.name} (${this.walkStops.length}/${WALK_STOPS.length})`, 'success');
      if (this.walkStops.length === WALK_STOPS.length) {
        this.memory.addObservation('We finished the district walk together. I can talk about my favourite stop.');
      }
    }
  }

  _trackPlayer(dt, approach) {
    const player = this.tree.find('Player');
    const stop = { vx: 0, vz: 0, status: player ? 'arrived' : 'noroute' };
    if (!player) return stop;
    const p = player.position;
    const here = this.position;
    const distance = this._commitment?.distance ?? this.followDistance;
    if (Math.abs(p.y - here.y) < 1.5 && Math.hypot(p.x - here.x, p.z - here.z) <= distance &&
        !this.tree.physics?.raycast?.([here.x, here.y + 0.6, here.z], [p.x, p.y + 0.6, p.z], { mask: 1 })) {
      if (this.navigator.status !== 'idle') this.navigator.cancel();
      this._followReplan = 0;
      return stop;
    }
    this._followReplan = (this._followReplan || 0) - dt;
    const goal = this.navigator.targetPos;
    const moved = !goal || Math.hypot(goal.x - p.x, goal.y - p.y, goal.z - p.z) > 0.8;
    if (this._followReplan <= 0 && (moved || this.navigator.status !== 'walking')) {
      const status = this.navigator.setTarget(here, this._navNodeNear(p));
      this._followReplan = status === 'noroute' ? 2 : 0.6;
    }
    const step = this.navigator.update(dt, here, this.speed);
    if (approach && step.status === 'arrived') {
      if (goal && Math.hypot(goal.x - p.x, goal.y - p.y, goal.z - p.z) < 0.1)
        return { vx: 0, vz: 0, status: 'stuck' };
      // The player has moved since we started this leg.
      this.navigator.cancel();
      this._followReplan = 0;
      return { vx: 0, vz: 0, status: 'walking' };
    }
    return step;
  }

  _wanderSteer(dt) {
    this._wanderTimer -= dt;
    const home = this.mode === 'wander' ? this._wanderHome || this.home : this.home;
    if (!this._wanderTarget || this._wanderTimer <= 0) {
      const r = this.tree.random;
      this._wanderTarget = {
        x: home.x + r.randfRange(-this.radius, this.radius),
        z: home.z + r.randfRange(-this.radius, this.radius),
      };
      this._wanderTimer = r.randfRange(1.5, 4);
      this.mode = this.mode === 'idle' ? 'idle' : 'wander';
    }
    const dx = this._wanderTarget.x - this.position.x;
    const dz = this._wanderTarget.z - this.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.4) return { vx: 0, vz: 0 };
    const mag = this.speed * 0.55;
    return { vx: (dx / d) * mag, vz: (dz / d) * mag };
  }

  // ---- mode progress -------------------------------------------------------

  _tickMode(dt, b) {
    if (this.mode === 'charge') {
      this._chargeT += dt;
      this.needs.energy = Math.min(1, this.needs.energy + dt / this.chargeTime);
      if (this._chargeT >= this.chargeTime) this._endCharge('complete');
    } else if (this.mode === 'rest') {
      this._restT += dt;
      this.needs.energy = Math.min(1, this.needs.energy + dt / (this.chargeTime * 1.5));
      this.needs.stress = Math.max(0, this.needs.stress - dt / 20);
      if (this._restT > 8 || this.needs.energy > 0.95) {
        this.mode = 'idle';
        this.currentActivity = this.profile.role;
      }
    } else if (this.mode === 'wait') {
      this._waitT -= dt;
      if (this._waitT <= 0) {
        this.mode = 'idle';
        if (this._commitment && this._commitment.kind === 'wait') {
          this.memory.addAction('wait', null, 'success');
          this.currentActivity = this.profile.role;
          this._clearCommitment(false);
        }
      }
    }
  }

  /**
   * Start charging at a post. INVARIANTS enforced here: the post must exist, the
   * NPC must be physically beside it (charging proximity), and the post must be
   * free. On success mode/activity/station are set together so they stay
   * consistent; the per-tick check in process() releases the post if the mode is
   * ever moved off 'charge' underneath us.
   */
  _beginCharge(chargerId) {
    const station = this.tree.getNodesInGroup('charger').find((c) => c.chargerId === chargerId);
    if (!station) return this._failCharge(`charging post ${chargerId} is gone`);
    const d = Math.hypot(station.position.x - this.position.x, station.position.z - this.position.z);
    if (d > this.chargeReach) return this._failCharge(`not close enough to ${chargerId} (${d.toFixed(1)} m away)`);
    if (!station.occupy(this)) return this._failCharge(`${chargerId} is occupied`);
    this._chargeStation = station;
    this._chargeT = 0;
    this.mode = 'charge';
    this.currentActivity = 'charging';
    this._record('action', 'execution', `charging at ${chargerId} (${d.toFixed(1)} m away)`, 'started');
    return true;
  }

  /** End charging however it ended, releasing the post and keeping state consistent. */
  _endCharge(reason) {
    const had = !!this._chargeStation;
    const wasCharging = this.mode === 'charge';
    if (this._chargeStation) {
      this._chargeStation.release();
      this._chargeStation = null;
    }
    this._chargeT = 0;
    if (wasCharging) this.mode = 'idle';
    this.currentActivity = this.profile.role;
    if (this._commitment && this._commitment.kind === 'charge') this._clearCommitment(true);
    if (had || wasCharging) {
      this.memory.addAction('use_charging_station', null, reason === 'complete' ? 'success' : 'cancelled', reason);
      this._record('action', 'execution', `charging ended (${reason})`, reason === 'complete' ? 'success' : 'cancelled');
    }
  }

  _failCharge(reason) {
    this._record('action', 'failure', reason, 'failed');
    this._failFlash = 0.6;
    if (this._commitment && this._commitment.kind === 'charge') this._clearCommitment(true);
    if (this.mode === 'charge') this.mode = 'idle';
    this.currentActivity = this.profile.role;
    return false;
  }

  _chargeStationGone() {
    // the post we were using was removed from the world: end charging cleanly
    if (this._chargeStation) this._endCharge('post removed');
  }

  // ---- conversation --------------------------------------------------------

  /** The player approached: open a conversation and greet in character. */
  beginConversation(opening = '') {
    if (this.convo.active) return;
    this.convo.active = true;
    this.convo.turnCount = 0;
    this.convo.epoch++;
    this.convo.spokenSentences = 0;
    this.convo._streamedText = '';
    this.convo.streamId = null;
    this._preConvoMode = this.mode; // remember what we were doing (follow, navigate…)
    this._setState('selected');
    // A companion already following the player can keep pace during a walk.
    this.mode = this._commitment?.kind === 'follow' ? 'follow' : 'conversation';
    this._record('conversation', 'observation', `${this.profile.name} began a conversation with the player`);
    if (opening) {
      Object.assign(this.convo, { finalSpeech: opening, lastError: null,
        streamRaw: '', pending: false, streaming: false, directive: null });
      return;
    }
    this._request({ userMessage: greetingPrompt(this.profile), priority: 'player', kind: 'greeting' });
  }

  submitMessage(text) {
    if (!this.convo.active) return;
    text = String(text).trim();
    if (!text) return;
    // conversation epoch: every player turn stamps the response it belongs to,
    // so a late reply from an older turn can never surface in the new one
    this.convo.epoch++;
    this.convo.spokenSentences = 0;
    this.convo._streamedText = '';
    this.memory.addConversation('player', text);
    this.convo.turnCount++;
    this._record('conversation', 'statement_player', `player: ${text}`);
    const hint = parseHungarianDirective(text) || parseEnglishDirective(text);
    if (!hint) this._noteToldPlace(text, 'the player');
    this._request({ userMessage: text, hint, priority: 'player', kind: 'player', epoch: this.convo.epoch });
  }

  /**
   * Incremental TTS while the reply streams: complete sentences of the
   * validated speech are spoken as soon as they exist — synthesis never waits
   * for the whole reply. The trailing fragment waits for the final response.
   */
  _pumpStreamingSpeech() {
    if (this.convo.directive) return; // validate before voicing a commitment
    const v = this._voice();
    if (!v || !this.convo.active) return;
    const partial = extractPartialSpeech(this.convo.streamRaw);
    if (!partial) return;
    const sentences = splitSentences(partial);
    if (!sentences.length) return;
    // the last element is a fragment unless it ends with a terminator
    let complete = sentences;
    const last = sentences[sentences.length - 1];
    if (last && !/[.!?…]$/.test(last.trim())) complete = sentences.slice(0, -1);
    const fresh = complete.slice(this.convo.spokenSentences);
    if (!fresh.length) return;
    this.convo.spokenSentences = complete.length;
    this.convo._streamedText = (this.convo._streamedText ? this.convo._streamedText + ' ' : '') + fresh.join(' ');
    v.speakSentences(this, fresh);
  }

  cancelGeneration() {
    this.convo.epoch++;
    if (this.convo.handle) {
      this.convo.handle.cancel();
      this.convo.handle = null;
    }
    this.convo.pending = false;
    this.convo.streaming = false;
    const v = this._voice();
    if (v) {
      v.clearThinking();
      // Iteration 6 (package C audit): cancelling the turn invalidates its
      // speech too — queued/pending synthesis and playback stop immediately
      // (the voice barge-in path already did this; the button/text path did not)
      v.cancelSpeech(this.profileId);
    }
    this._record('conversation', 'observation', `${this.profile.name} cancelled a generation`, 'cancelled');
  }

  endConversation() {
    if (!this.convo.active) return;
    this.cancelGeneration();
    this.convo.active = false;
    // resume whatever the citizen is committed to — but never disturb an active
    // charge (it completes on its own); a follow stays a follow, a navigation
    // request keeps walking, otherwise back to its own routine
    if (this.mode === 'charge') {
      // keep charging; the post stays occupied until the charge finishes
    } else {
      const c = this._commitment;
      if (c && c.kind === 'follow') this.mode = 'follow';
      else if (c?.kind === 'directions') {
        const result = this._askDirections(c.target, c.place);
        if (!result.ok) {
          this._clearCommitment(true);
          this.mode = 'idle';
          this.memory.addAction('ask_for_directions', c.target, 'failed', result.reason);
        }
      }
      else if (c?.kind === 'wait') this.mode = 'wait';
      else if (c && (c.kind === 'navigate' || c.kind === 'charge' || c.kind === 'approach')) this.mode = 'navigate';
      else this.mode = 'idle';
    }
    this._preConvoMode = null;
    this._setState('idle');
    this._record('conversation', 'observation', `${this.profile.name} ended the conversation`);
  }

  _request({ userMessage, priority, epoch, kind, hint }) {
    const b = this._ensureBrain();
    if (!b) return;
    const turnEpoch = epoch || ++this.convo.epoch;
    this._perceive();
    // Iteration 6: the reasoning budget is chosen DETERMINISTICALLY (profiles.js) —
    // a greeting or a casual question never spends reasoning tokens; only a
    // genuinely complex request gets bounded reasoning.
    const prof = resolveProfile(classifyTurn(kind || 'player', userMessage, { hasCommitment: !!this._commitment }));
    this._noteInference(prof, this.convo.active ? 'conversation' : 'greeting');
    const messages = buildMessages(this.profile, {
      observationText: this._observation ? this._observation.text : '',
      memoryContext: this.memory.toContext(),
      conversation: this.memory.recentConversation().slice(0, kind === 'player' ? -1 : undefined),
      userMessage,
      clockText: this._clockLine(),
      slim: prof.slim,
    });
    const story = this.tree.find('Dialogue')?.story;
    if (story && this.convo.active) {
      messages[0].content += '\nLocal news: ' + story.context(this.profileId) +
        ' Discuss it only if relevant. The player controls the power choice. Never claim to have switched it yourself. Match the language of the latest player message.';
    }
    const clue = this.tree.find('Dialogue')?.calls?.context(this.profileId);
    if (clue && this.convo.active) messages[0].content += '\n' + clue;
    const aftermath = this.tree.find('EchoFight')?.outcome;
    if (aftermath && this.convo.active) messages[0].content += '\nDistrict broadcast: ' + aftermath;
    this.convo.directive = hint;
    if (hint) {
      this.convo.requestLanguage = parseEnglishDirective(userMessage) ? 'English' : 'Hungarian';
      messages[0].content += `\nReply in ${this.convo.requestLanguage}, in character. ` +
        'If willing, use intent "agree", accepted true and actions ' + JSON.stringify([hint]) +
        '. Otherwise refuse or clarify, accepted false and actions [].';
    }
    this.convo.streamRaw = '';
    this.convo.finalSpeech = '';
    this.convo.lastError = null;
    this.convo.streaming = true;
    this.convo.pending = true;
    // stall watchdog state (Iteration 5.1): a turn that produces no tokens for
    // too long is cancelled honestly instead of hanging on the transport timeout
    this.convo.requestedAt = this.tree.time;
    this.convo.tokenAt = null;
    this.convo._stallWarned = false;
    this._setState('thinking');
    const v = this._voice();
    if (v) v.markThinking();
    const handle = b.queue.submit({
      npcId: this.profile.id,
      priority,
      messages,
      maxTokens: prof.maxTokens,
      temperature: prof.temperature,
      reasoning: prof.reasoning,
      onToken: (t) => {
        // stale-turn guard: tokens of a superseded turn must not pollute the
        // stream of the turn that replaced it
        if (turnEpoch !== this.convo.epoch) return;
        this.convo.streamRaw += t;
        this.convo.tokenAt = this.tree.time;
      },
    });
    this.convo.handle = handle;
    handle.promise
      .then((text) => this._onResponse(text, priority, turnEpoch, hint))
      .catch((err) => this._onResponseError(err, priority, turnEpoch));
  }

  _onResponse(text, priority, turnEpoch, hint) {
    // stale-response guard: a reply from a superseded turn never surfaces
    if (turnEpoch !== undefined && turnEpoch !== this.convo.epoch) return;
    this.convo.pending = false;
    this.convo.streaming = false;
    this.convo.handle = null;
    const v = this._voice();
    if (v) v.clearThinking();
    if (text == null) {
      // cancelled
      this.convo.finalSpeech = '';
      this._setState(this.convo.active ? 'selected' : 'idle');
      return;
    }
    const raw = extractJson(text);
    let proposal = null;
    if (raw) {
      const val = validateProposal(raw, { maxSpeechChars: config.maxSpeechChars });
      if (val.ok) proposal = val.proposal;
      else this._record('llm', 'failure', `proposal invalid: ${val.error}`, 'failed');
    }
    if (!proposal) {
      // the model spoke but not as valid JSON: salvage its words, never invent any
      const salvaged = salvageSpeech(text);
      if (!salvaged?.trim()) {
        this._onResponseError(new Error('Incomplete reply — please try again'), priority, turnEpoch);
        return;
      }
      proposal = {
        speech: salvaged.trim(),
        intent: 'none',
        accepted: true,
        actions: [],
      };
    }

    if (/^[.…\s]+$/.test(proposal.speech) && !proposal.actions.length) {
      this._onResponseError(new Error('Empty reply — please try again'), priority, turnEpoch);
      return;
    }
    if (hint) {
      proposal = reconcileDirective(hint, proposal, raw);
      if (proposal.actions.length) {
        const failure = this._executeProposal(proposal);
        if (failure) {
          proposal.accepted = false;
          proposal.intent = 'refuse';
          proposal.reason = failure;
          proposal.speech = this.convo.requestLanguage === 'English' ? failure
            : failure.includes('already at') ? 'Már itt vagyok.'
            : failure.includes('do not know') ? 'Nem tudom, merre van. Útba igazítasz?'
            : failure.includes('route') ? 'Most nem találok oda járható utat.'
            : 'Ezt most nem tudom megtenni.';
        }
      }
    }
    this.convo.finalSpeech = proposal.speech;
    this._lastProposal = { speech: proposal.speech.slice(0, 120), intent: proposal.intent, actions: proposal.actions.map((a) => a.type + (a.target ? ':' + a.target : '')) };
    this.memory.addConversation('npc', proposal.speech);
    this._record('llm', 'plan', `${this.profile.name} proposed: "${proposal.speech.slice(0, 80)}" intent=${proposal.intent} actions=${proposal.actions.length}`);
    if (proposal.memory) for (const m of proposal.memory) this.memory.addObservation(m.text);

    // speak the reply: sentences already streamed were spoken incrementally —
    // say only what is left, or (if the final text diverged) start over cleanly
    if (this.convo.active && v) {
      const streamed = this.convo._streamedText || '';
      if (streamed && proposal.speech.startsWith(streamed)) {
        const tail = proposal.speech.slice(streamed.length).trim();
        if (tail) v.speak(this, tail);
      } else if (streamed) {
        v.cancelSpeech(this.profileId);
        v.speak(this, proposal.speech);
      } else {
        v.speak(this, proposal.speech);
      }
      this.convo._streamedText = '';
      this.convo.spokenSentences = 0;
    }

    // execute the proposed actions (validated), unless it is a pure refusal
    if (!hint && proposal.actions.length && proposal.accepted !== false) {
      this._executeProposal(proposal);
    } else if (proposal.intent === 'refuse' || proposal.accepted === false) {
      this._record('decision', 'statement_npc', `${this.profile.name} declined${proposal.reason ? `: ${proposal.reason}` : ''}`);
    }
    this._setState(this.convo.active ? 'selected' : 'idle');
  }

  _onResponseError(err, priority, turnEpoch) {
    if (turnEpoch !== undefined && turnEpoch !== this.convo.epoch) return;
    this.convo.pending = false;
    this.convo.streaming = false;
    this.convo.handle = null;
    const v = this._voice();
    if (v) v.clearThinking();
    if (err && err.cancelled) {
      this.convo.finalSpeech = '';
      this._setState(this.convo.active ? 'selected' : 'idle');
      return;
    }
    const b = this._ensureBrain();
    this.convo.lastError = (err && err.message) || 'request failed';
    this._record('llm', 'failure', `request failed: ${this.convo.lastError} (provider ${b ? b.providerName : '?'})`, 'failed');
    this.convo.finalSpeech = '';
    this._setState(this.convo.active ? 'selected' : 'idle');
  }

  /**
   * Recovery from a stalled turn (Iteration 5.1): a submitted conversation turn
   * that has produced NO tokens for too long is a stalled conversation — the
   * transport timeout alone leaves the player waiting up to 120 s with no
   * feedback. At stallWarnS the wait is recorded (attributable in the
   * Observatory); at stallCancelS the generation is cancelled and the panel says
   * so honestly: the conversation stays usable, the player asks again. Tokens
   * that ARE arriving mean a slow but working model — never cancelled here.
   */
  _checkStall(t) {
    const c = this.convo;
    const sinceToken = c.tokenAt != null ? t - c.tokenAt : t - (c.requestedAt != null ? c.requestedAt : t);
    if (sinceToken < config.stallWarnS) return;
    if (!c._stallWarned) {
      c._stallWarned = true;
      const b = this._ensureBrain();
      this._record(
        'llm',
        'observation',
        `${this.profile.name}: no tokens for ${Math.round(sinceToken)} s — still waiting (queue pending: ${b ? b.queue.pendingCount() : '?'})`,
      );
    }
    if (sinceToken < config.stallCancelS) return;
    c.epoch++;
    c._stallWarned = false;
    const handle = c.handle;
    c.handle = null;
    if (handle) handle.cancel();
    c.pending = false;
    c.streaming = false;
    c.lastError = 'the reply stalled — ask again';
    const v = this._voice();
    if (v) v.clearThinking();
    this._setState(c.active ? 'selected' : 'idle');
    this._record('llm', 'failure', `${this.profile.name}: stalled — no tokens for ${Math.round(sinceToken)} s, generation cancelled, conversation stays usable`, 'failed');
  }

  // ---- NPC-to-NPC conversations (Iteration 5) ---------------------------------

  /** The NPC whose social approach is targeting me right now (or null). */
  _incomingApproach() {
    for (const n of this.tree.getNodesInGroup('npc')) {
      if (n === this) continue;
      if (n.social && n.social.active && n.social.phase === 'approach' && n.social.partner === this) return n;
    }
    return null;
  }

  /**
   * The deterministic initiation check (no LLM): compatible nearby citizens,
   * cooldowns, the district cap, my own availability. Shared by the utility
   * pre-check and the scored socialize path.
   */
  _trySocialInitiate() {
    const brain = this._ensureBrain();
    const npcs = this.tree.getNodesInGroup('npc');
    // candidates: people SEEN (FOV + LOS) or SENSED nearby (proximity sense) —
    // still a perspective, never the whole district (Iteration 6)
    const obs = this._observation;
    const recs = obs ? [...obs.data.nearbyNpcs, ...(obs.data.sensedNpcs || [])] : [];
    const candidates = recs
      .map((n) => ({ npc: npcs.find((x) => x.profileId === n.id), distance: n.distance }))
      .filter((c) => c.npc);
    return shouldInitiate(this, this.tree.time, {
      mode: this.mode,
      hasCommitment: !!this._commitment,
      playerConvoActive: this.convo.active,
      board: brain ? brain.socialBoard : null,
      candidates,
    });
  }

  /** Walk to a nearby citizen to talk (deterministic decision already made). */
  _askDirections(id, place) {
    const other = this.tree.getNodesInGroup('npc').find(n => n.profileId === id);
    if (!other || other.convo.active || other.social.active) return { ok: false, reason: 'partner unavailable' };
    const board = this._ensureBrain()?.socialBoard;
    if (!config.social.enabled || !board?.canStart(this.profileId, id, this.tree.time))
      return { ok: false, reason: 'conversation unavailable' };
    this._startSocialApproach(other, 'asking for directions');
    this.social.localOnly = true;
    this._askPlace = place || 'the way from here';
    return { ok: true };
  }

  _startSocialApproach(other, reason) {
    this._clearCommitment(true);
    const board = this._ensureBrain() ? this._ensureBrain().socialBoard : null;
    if (board) board.beginThread(); // the approach occupies a district slot
    this.social = { active: true, phase: 'approach', partner: other, turns: 0, reason, startedAt: this.tree.time, lastStatement: '', registered: false, threadOwner: this.profileId };
    this._commitment = { kind: 'approach_npc', target: other.profileId, actionType: 'approach_npc', social: true };
    this.mode = 'navigate';
    this.navigator.setTarget(this.position, this._navNodeNear(other.globalPosition));
    this._currentAction = { type: 'approach_npc', target: other.profileId, nav: true };
    this._pendingActivity = 'idle';
    this.currentActivity = `going to talk with ${other.profile.name}`;
    this._record('movement', 'plan', `${this.profile.name} is walking to talk with ${other.profile.name} (${reason})`, 'started');
  }

  /** Per-tick social progress: approach arrival + give-up timeout. */
  _tickSocial(dt, t) {
    const other = this.social.partner;
    if (!other) {
      this.endSocialConversation('the partner is gone');
      return;
    }
    if (this.social.phase === 'talking' && this.social.turns === 0 && t - (this.social.talkingAt || t) > 6) {
      // safety valve: a conversation that never got a first turn under way
      // (however it happened) must not stick open forever
      this.endSocialConversation('the conversation never got under way');
      return;
    }
    if (this.social.phase === 'approach') {
      // declined? stop chasing and release the conversation reservation
      const resp = other._inviteResponse;
      if (resp && resp.from === this.profileId && !resp.accept && t - resp.t < 3) {
        this.endSocialConversation(`${other.profile.name} declined (${resp.reason || 'not in the mood'})`);
        return;
      }
      const d = Math.hypot(other.position.x - this.position.x, other.position.z - this.position.z);
      if (Math.abs(other.position.y - this.position.y) < 1.5 && d <= (config.social.approachRange ?? 2.3)) {
        this._beginSocialConversation();
      } else if (t - this.social.startedAt > 30) {
        this.endSocialConversation('could not reach the partner in time');
      } else if (t - (this._lastRetarget || 0) > 1.5) {
        // the partner wanders: re-plan toward their LIVE position, not a stale point
        this._lastRetarget = t;
        this.navigator.setTarget(this.position, this._navNodeNear(other.globalPosition));
      }
    }
  }

  _maybeBeginSocial() {
    const other = this.social.partner;
    if (!other) {
      this.endSocialConversation('the partner is gone');
      return;
    }
    const d = Math.hypot(other.position.x - this.position.x, other.position.z - this.position.z);
    if (Math.abs(other.position.y - this.position.y) < 1.5 && d <= (config.social.approachRange ?? 2.3) * 1.25) {
      this._beginSocialConversation();
    } else {
      // the partner moved: re-target once from the live position
      this.navigator.setTarget(this.position, this._navNodeNear(other.globalPosition));
    }
  }

  /** Face to face: register on the board, hand the first turn to the LLM. */
  _beginSocialConversation() {
    const other = this.social.partner;
    // The receiver weighs the invitation AT THE MOMENT OF MEETING (personality,
    // needs, commitments) — their decision tick may lag the arrival, so the
    // gate lives here, not only in the early _inviteResponse signal. A decline
    // ends the chase honestly and releases the reservation.
    const resp = evaluateInvitation(other, this);
    if (!resp.accept) {
      this.endSocialConversation(`${other.profile.name} declined (${resp.reason})`);
      return;
    }
    const brain = this._ensureBrain();
    this.social.phase = 'talking';
    this.social.talkingAt = this.tree.time;
    this.social.registered = true;
    this._clearCommitment(true); // silent: the approach commitment is spent
    this.mode = 'conversation';
    this.currentActivity = `talking with ${other.profile.name}`;
    if (brain && brain.socialBoard) brain.socialBoard.registerStart();
    this._record('conversation', 'observation', `${this.profile.name} began a conversation with ${other.profile.name} (${this.social.reason})`);
    // a directions request arrived with the approach: the first turn asks it
    if (this._askPlace) {
      this.social.question = this._askPlace;
      this._askPlace = null;
    }
    other.onSocialPartnerStart(this);
    if (this.social.localOnly) other.social.localOnly = true;
    this._socialTurn();
  }

  /** The partner initiated: stand and listen. */
  onSocialPartnerStart(me) {
    this._inviteResponse = null; // the conversation decided it; the response is spent
    if (this.social.active) {
      // mutual race (safety net): my own approach was overtaken by theirs —
      // convert it into their conversation and free my approach thread
      if (this.social.partner === me && this.social.phase === 'approach') {
        const board = this._ensureBrain() ? this._ensureBrain().socialBoard : null;
        if (board) board.endThread();
        this._clearCommitment(true);
        this.navigator.cancel();
        if (this.mode !== 'charge') {
          this.mode = 'conversation';
          this.currentActivity = `talking with ${me.profile.name}`;
        }
        this.social.phase = 'talking';
        this.social.registered = true;
        this.social.threadOwner = me.profileId;
        this._record('conversation', 'observation', `${this.profile.name} joined ${me.profile.name}'s conversation`);
      }
      return;
    }
    this.social = {
      active: true,
      phase: 'talking',
      partner: me,
      turns: 0,
      reason: `${me.profile.name} came to talk`,
      startedAt: this.tree.time,
      lastStatement: '',
      registered: true,
      threadOwner: me.profileId, // the initiator owns the district slot
    };
    if (this.mode !== 'charge') {
      this.mode = 'conversation';
      this.currentActivity = `talking with ${me.profile.name}`;
    }
    this._record('conversation', 'observation', `${this.profile.name} is listening to ${me.profile.name}`);
  }

  /** The partner said something: remember it (as a partner turn) and reply. */
  onSocialPartnerStatement(text, fromNode) {
    if (!this.social.active || this.social.partner !== fromNode) return;
    this.memory.addConversation('partner', text);
    this.social.lastStatement = text;
    this._record('conversation', 'statement_npc', `${fromNode.profile.name}: ${String(text).slice(0, 90)}`);
    this._noteToldPlace(text, fromNode.profile.name);
    if (this._socialHandle) return; // my turn is already in flight
    this._socialTurn();
  }

  /**
   * A place the speaker named becomes a TOLD belief about it (Iteration 6
   * individual spatial knowledge): provenance is the speaker, the confidence
   * is what a report earns — never an observed fact.
   */
  _noteToldPlace(text, speakerName) {
    const locId = resolveLocation(text);
    if (!locId) return;
    const l = getLocation(locId);
    this.memory.knowPlace(locId, l ? l.pos : null, this.tree.time, 'told', { toldBy: speakerName, note: String(text).slice(0, 140) });
    this._record('perception', 'statement_npc', `${speakerName} mentioned ${locId} — noted as told, not verified`);
  }

  /** Send one social turn through the shared inference queue (priority: npc). */
  _socialTurn() {
    const other = this.social.partner;
    const b = this._ensureBrain();
    if (!b || !other || !this.social.active) return;
    this._perceive();
    const talkedBefore = this._socialPartners.includes(other.profileId);
    const isFirst = this.social.turns === 0 && !this.social.lastStatement;
    const userMessage = this.social.question
      ? socialAskPrompt(this.social.question, partnerSummary(other))
      : isFirst
        ? socialGreetingPrompt(partnerSummary(other), talkedBefore)
        : socialReplyPrompt(this.social.lastStatement);
    this.social.turns++;
    const socialInput = {
      speakerProfile: this.profile,
      partnerSummaryText: partnerSummary(other),
      observationText: this._observation ? this._observation.text : '',
      memoryContext: this.memory.toContext(),
      conversation: this.memory.recentConversation().filter((c) => c.role === 'npc' || c.role === 'partner').slice(-6),
      userMessage,
    };
    const messages = buildSocialMessages(socialInput);
    // Keep player transcripts, overheard speech and private memory local.
    const albMessages = config.freeAlbEnabled && !this.social.localOnly
      ? buildSocialMessages({ ...socialInput, memoryContext: '', conversation: [] }) : undefined;
    // NPC-to-NPC turns are ordinary conversation: instant profile (no reasoning
    // tokens), short by prompt design (10-30 spoken tokens per turn)
    const prof = resolveProfile(classifyTurn('social', ''));
    this._noteInference(prof, 'npc-to-npc');
    const handle = b.queue.submit({
      npcId: this.profile.id,
      priority: 'npc',
      messages, albMessages,
      maxTokens: prof.maxTokens,
      temperature: prof.temperature,
      reasoning: prof.reasoning,
      onToken: () => {},
    });
    this._socialHandle = handle;
    this.social.question = null;
    handle.promise.then(
      (text) => { if (this._socialHandle === handle) this._onSocialResponse(text); },
      () => { if (this._socialHandle === handle) this.endSocialConversation('the thought was lost'); },
    );
  }

  _onSocialResponse(text) {
    this._socialHandle = null;
    if (text == null) {
      this.endSocialConversation('the generation was cancelled');
      return;
    }
    const other = this.social.partner;
    if (!this.social.active || !other) return;
    const raw = extractJson(text);
    let proposal = null;
    if (raw) {
      const val = validateProposal(raw, { maxSpeechChars: config.maxSpeechChars });
      if (val.ok) proposal = val.proposal;
      else this._record('llm', 'failure', `social proposal invalid: ${val.error}`, 'failed');
    }
    if (!proposal) {
      const salvaged = salvageSpeech(text);
      proposal = { speech: salvaged && salvaged.trim() ? salvaged.trim() : '', intent: 'none', accepted: true, actions: [] };
      if (!salvaged) this._record('llm', 'failure', 'no parsable social proposal or speech', 'failed');
    }
    if (!proposal.speech.trim() || this.social.lastOwnSpeech === proposal.speech.trim()) {
      this.endSocialConversation('empty or repeated reply');
      return;
    }
    this.social.lastOwnSpeech = proposal.speech.trim();
    if (proposal.speech) {
      this._lastProposal = { speech: proposal.speech.slice(0, 120), intent: proposal.intent, actions: proposal.actions.map((a) => a.type + (a.target ? ':' + a.target : '')), social: other.profile.name };
      this.memory.addConversation('npc', proposal.speech);
      this.social.lastStatement = proposal.speech;
      this._record('llm', 'plan', `${this.profile.name} told ${other.profile.name}: "${proposal.speech.slice(0, 80)}"`);
      if (proposal.memory) for (const m of proposal.memory) this.memory.addObservation(m.text);
      // speak it: spatial audio at THIS citizen's position; nearby citizens
      // (including the partner and any eavesdroppers) hear it through playback
      const v = this._voice();
      if (v) v.speak(this, proposal.speech);
      // hand the statement to the partner for their turn
      other.onSocialPartnerStatement(proposal.speech, this);
    }
    if (proposal.actions.length && proposal.accepted !== false) {
      this._executeProposal(proposal);
    } else if (proposal.intent === 'refuse' || proposal.accepted === false) {
      this._record('decision', 'statement_npc', `${this.profile.name} declined in conversation${proposal.reason ? `: ${proposal.reason}` : ''}`);
    }
    // natural termination checks (both sides check; the board cooldown applies once)
    const S = config.social;
    if (this.social.turns >= (S.maxTurns ?? 6)) this.endSocialConversation('the conversation ran its course');
    else if (this.needs.social < 0.3) this.endSocialConversation('social need satisfied');
  }

  /**
   * End the social conversation. `opts.cancelSpeech` silences this citizen
   * immediately (the player barging in); a natural end lets the last sentence
   * finish. The board cooldown is registered exactly once, by the side that
   * initiated the end.
   */
  endSocialConversation(reason, opts = {}) {
    if (!this.social.active) return;
    const other = this.social.partner;
    if (this.social.phase === 'approach') {
      this._askPlace = null;
      this._clearCommitment(true);
      this.mode = 'idle';
    }
    const brain = this._ensureBrain();
    const board = brain ? brain.socialBoard : null;
    if (board) {
      if (this.social.registered) {
        // the conversation ended: cooldowns + slot accounting, exactly once
        board.registerEnd(this.profileId, other ? other.profileId : this.profileId, this.tree.time);
      } else {
        // an approach that never became a conversation: free the slot, cool the pair
        board.endThread();
        if (other) board.setPairCooldown(this.profileId, other.profileId, this.tree.time);
      }
    }
    this._record('conversation', 'observation', `${this.profile.name} ended the conversation with ${other ? other.profile.name : 'someone'} (${reason})`);
    if (other && !this._socialPartners.includes(other.profileId)) this._socialPartners.push(other.profileId);
    while (this._socialPartners.length > 4) this._socialPartners.shift();
    if (this._socialHandle) {
      this._socialHandle.cancel();
      this._socialHandle = null;
    }
    this.social = { active: false, phase: null, partner: null, turns: 0, reason, startedAt: 0, lastStatement: '', registered: false };
    if (this.mode === 'conversation') {
      const c = this._commitment;
      if (c && c.kind === 'follow') this.mode = 'follow';
      else if (c && (c.kind === 'navigate' || c.kind === 'charge')) this.mode = 'navigate';
      else this.mode = 'idle';
      this.currentActivity = this.profile.role;
    }
    if (opts.cancelSpeech) {
      const v = this._voice();
      if (v) v.cancelSpeech(this.profileId);
    }
    if (other && typeof other.onSocialEnd === 'function') other.onSocialEnd(reason, this);
  }

  /** Mirror cleanup when the partner ended the conversation. */
  onSocialEnd(reason, byNode) {
    if (!this.social.active || this.social.partner !== byNode) return;
    if (this._socialHandle) {
      this._socialHandle.cancel();
      this._socialHandle = null;
    }
    if (byNode && !this._socialPartners.includes(byNode.profileId)) this._socialPartners.push(byNode.profileId);
    while (this._socialPartners.length > 4) this._socialPartners.shift();
    this._record('conversation', 'observation', `${this.profile.name} stopped talking with ${byNode ? byNode.profile.name : 'someone'} (${reason})`);
    this.social = { active: false, phase: null, partner: null, turns: 0, reason, startedAt: 0, lastStatement: '', registered: false };
    if (this.mode === 'conversation') {
      this.mode = 'idle';
      this.currentActivity = this.profile.role;
    }
  }

  /**
   * Eavesdropping (Iteration 5): a sentence spoken nearby was actually
   * delivered past this citizen. It is remembered WITH provenance — who spoke,
   * how far, and that it is a reported statement, never an observed fact.
   */
  onHeardSentence(speakerNode, text, distance) {
    if (!speakerNode || speakerNode === this) return;
    // a conversation partner's words are already a direct partner turn
    if (this.social.active && this.social.partner === speakerNode) return;
    this.memory.addHeard(speakerNode.profile.name, text, distance);
    this._record('conversation', 'statement_npc', `overheard ${speakerNode.profile.name} (${distance != null ? distance.toFixed(1) + ' m' : 'nearby'}): "${String(text).slice(0, 70)}"`);
  }

  // ---- action execution ----------------------------------------------------

  _actionContext(checkRoutes = false) {
    const player = this.tree.find('Player');
    const chargers = this.tree.getNodesInGroup('charger').map((c) => {
      const loc = getLocation(c.chargerId);
      return { id: c.chargerId, pos: loc ? loc.pos : [c.position.x, c.position.y, c.position.z], occupied: c.occupied };
    });
    // Iteration 6: only the people this citizen actually SEES or SENSES — an
    // action is judged against its own perspective, never against the district.
    const npcs = [];
    const byId = (id) =>
      id === 'Player' ? this.tree.find('Player') : this.tree.getNodesInGroup('npc').find((n) => n.profileId === id);
    const obs = this._observation;
    if (obs) {
      for (const [list, seen] of [
        [obs.data.nearbyNpcs, true],
        [obs.data.sensedNpcs || [], false],
      ]) {
        for (const rec of list) {
          const node = byId(rec.id);
          if (node) npcs.push({ id: rec.id, name: rec.name, seen, pos: { x: node.position.x, y: node.position.y, z: node.position.z } });
        }
      }
    }
    return {
      pos: { x: this.position.x, y: this.position.y, z: this.position.z },
      selfId: this.profile.id,
      selfName: this.profile.name,
      playerExists: !!player,
      npcs,
      chargers: chargers.map((charger) => ({
        ...charger,
        reachable: !checkRoutes || (!charger.occupied && !!getLocation(charger.id) &&
          this.tree.time >= (this._chargerBlockedUntil?.[charger.id] || 0) &&
          this._planRoute(this.position, getLocation(charger.id).navNode).found),
      })),
      mode: this.mode,
      following: !!(this._commitment && this._commitment.kind === 'follow'),
      currentLocation: this._here,
      knownPlaces: this.memory.knownPlaceIds(),
    };
  }

  _executeProposal(proposal) {
    let prev = null;
    let failure = null;
    for (const action of proposal.actions) {
      const shape = validateShape(action);
      if (!shape.ok) {
        failure = shape.reason;
        this._record('action', 'failure', `rejected ${action.type}: ${shape.reason}`, 'failed');
        this.memory.addAction(action.type, action.target, 'failed', shape.reason);
        this._failFlash = 0.5;
        continue;
      }
      const ctx = this._actionContext(action.type === 'use_charging_station');
      const sem = validateSemantics(action, ctx);
      if (!sem.ok) {
        failure = sem.reason;
        this._record('action', 'failure', `rejected ${action.type}: ${sem.reason}`, 'failed');
        this.memory.addAction(action.type, action.target, 'failed', sem.reason);
        this._failFlash = 0.5;
        continue;
      }
      const conflict = prev ? findConflict(prev, action) : null;
      if (conflict) {
        this._record('action', 'failure', `rejected ${action.type}: ${conflict}`, 'failed');
        continue;
      }
      const res = this._executeAction(action, sem);
      this._record('action', res.ok ? 'execution' : 'failure', `${action.type}${action.target ? ` ${action.target}` : ''}: ${res.ok ? 'accepted' : res.reason}`, res.ok ? 'started' : 'failed');
      if (!res.ok) {
        failure = res.reason;
        this.memory.addAction(action.type, action.target, 'failed', res.reason);
        this._failFlash = 0.5;
        continue;
      }
      this.memory.addAction(action.type, action.target, 'pending');
      prev = action;
      const kind = ACTION_TYPES[action.type].kind;
      if (kind === 'navigate' || kind === 'mode') break; // one physical state at a time
    }
    return prev ? null : failure;
  }

  _executeAction(action, sem) {
    switch (action.type) {
      case 'speak':
      case 'look_at': {
        if (action.type === 'look_at' && action.target) {
          const locId = resolveLocation(action.target);
          if (locId) {
            const l = getLocation(locId);
            this.facing = Math.atan2(l.pos[0] - this.position.x, l.pos[2] - this.position.z);
          }
        }
        return { ok: true };
      }
      case 'wait': {
        this._clearCommitment(true);
        this.mode = 'wait';
        this._waitT = action.seconds || 2;
        this._commitment = { kind: 'wait', actionType: 'wait' };
        this.currentActivity = 'waiting';
        return { ok: true };
      }
      case 'rest': {
        this._clearCommitment(true);
        this.mode = 'rest';
        this._restT = 0;
        this.currentActivity = 'resting';
        return { ok: true };
      }
      case 'move_to':
      case 'enter_building':
      case 'go_to_rooftop':
      case 'use_stairs': {
        this._clearCommitment(true);
        const loc = getLocation(sem.locationId);
        return this._startNavigation(loc.navNode, sem.locationId, { kind: 'navigate', target: sem.locationId, actionType: action.type }, 'idle')
          ? { ok: true }
          : { ok: false, reason: 'no route' };
      }
      case 'exit_building': {
        this._clearCommitment(true);
        // step out to the nearest street/sidewalk node
        const out = this._nearestExteriorNav();
        return this._startNavigation(out, 'the street', { kind: 'navigate', target: out, actionType: 'exit_building' }, 'idle') ? { ok: true } : { ok: false, reason: 'no route' };
      }
      case 'approach_player': {
        const player = this.tree.find('Player');
        if (!player) return { ok: false, reason: 'the player is not here' };
        this._clearCommitment(true);
        this._followReplan = 0.5;
        const goal = { kind: 'approach', target: 'Player', actionType: 'approach_player', distance: action.distance ?? 1.5 };
        return this._startNavigation(this._navNodeNear(player.position), 'Player', goal, 'idle')
          ? { ok: true } : { ok: false, reason: 'no route' };
      }
      case 'ask_for_directions': {
        if (this.social.active) return { ok: false, reason: 'busy' };
        if (!this.convo.active) return this._askDirections(sem.npcTarget, sem.place);
        // Reserve no social slot while the player still owns the conversation.
        this._clearCommitment(true);
        this._commitment = { kind: 'directions', target: sem.npcTarget, place: sem.place };
        this.mode = 'conversation';
        return { ok: true };
      }
      case 'approach_npc': {
        const other = this.tree.getNodesInGroup('npc').find((n) => n.profileId === sem.npcTarget);
        if (!other) return { ok: false, reason: 'they are not here' };
        this._clearCommitment(true);
        this._commitment = { kind: 'approach', target: sem.npcTarget, actionType: 'approach_npc' };
        this.mode = 'navigate';
        this.navigator.setTarget(this.position, this._navNodeNear(other.position));
        this._currentAction = { type: 'approach_npc', target: sem.npcTarget, nav: true };
        this._pendingActivity = 'idle';
        this.currentActivity = `approaching ${other.profile.name}`;
        return { ok: true };
      }
      case 'follow_player': {
        this._clearCommitment(true);
        this.mode = 'follow';
        this.navigator.cancel();
        this._followReplan = 0;
        this._commitment = { kind: 'follow', actionType: 'follow_player', distance: action.distance };
        this.memory.addCommitment('follow', 'Player', 'following the player');
        this.currentActivity = 'following the player';
        this._record('decision', 'plan', `${this.profile.name} will follow the player`);
        return { ok: true };
      }
      case 'stop_following': {
        const wasFollowing = !!(this._commitment && this._commitment.kind === 'follow');
        this._clearCommitment(true);
        this.mode = this.convo.active ? 'conversation' : 'idle';
        this.currentActivity = this.profile.role;
        return wasFollowing ? { ok: true } : { ok: false, reason: 'not following' };
      }
      case 'use_charging_station': {
        this._clearCommitment(true);
        const loc = getLocation(sem.chargerId);
        if (!loc) return { ok: false, reason: 'no such post' };
        this._commitment = { kind: 'charge', target: sem.chargerId, actionType: 'use_charging_station' };
        this._pendingActivity = 'charge';
        return this._startNavigation(loc.navNode, sem.chargerId, this._commitment, 'charge') ? { ok: true } : { ok: false, reason: 'no route' };
      }
      case 'resume_activity': {
        this._clearCommitment(true);
        this.mode = 'idle';
        this._plan = null;
        this.currentActivity = this.profile.role;
        return { ok: true };
      }
      case 'capture_view': {
        // turn toward the target FIRST (the body physically faces it), then
        // capture this citizen's own view and inspect it (package G)
        if (action.target) {
          const locId = resolveLocation(action.target);
          if (locId) {
            const l = getLocation(locId);
            this.facing = Math.atan2(l.pos[0] - this.position.x, l.pos[2] - this.position.z);
          }
          // a direction word with no place: keep facing as-is (already set)
        }
        return this._captureAndInspect() ? { ok: true } : { ok: false, reason: 'view capture is unavailable here' };
      }
      case 'recall_location': {
        const e = this.memory.recall(sem.locationId);
        const l = getLocation(sem.locationId);
        if (e) {
          const how =
            e.source === 'visited'
              ? `I have been there ${e.visits} time${e.visits === 1 ? '' : 's'}`
              : e.source === 'told'
                ? `${e.toldBy || 'someone'} told me about it — I have not verified it myself`
                : e.source === 'observed' || e.source === 'initial'
                  ? 'I know it'
                  : 'I am unsure about it';
          this.memory.addObservation(`Recalled ${l ? l.name : sem.locationId}: ${how}${e.note ? ` — "${e.note}"` : ''}`);
          this._record('perception', 'observation', `${this.profile.name} recalled ${sem.locationId} (${e.source}, confidence ${e.confidence.toFixed(2)})`);
        }
        return { ok: true };
      }
      default:
        return { ok: false, reason: 'unhandled' };
    }
  }

  /** The inference budget this NPC's last request carried (Observatory honesty). */
  _noteInference(prof, what) {
    this._lastInference = { profile: prof.name, reasoning: prof.reasoning, maxTokens: prof.maxTokens, what, at: this.tree.time };
  }

  /** Which navigation actually serves this NPC right now (Observatory honesty). */
  _planMode() {
    const mode = (config.navigation || {}).mode || 'auto';
    if (mode === 'waypoints') return 'waypoints';
    const b = this._ensureBrain();
    const grid = b ? b.navGrid : null;
    return grid && grid.built ? 'grid' : 'waypoints(fallback)';
  }

  /**
   * Route planning for this NPC: the derived navigation grid when it is built
   * and the mode allows it, else the waypoint graph (compatibility fallback).
   * `target`: a waypoint id, [x,y,z] or {x,y,z}.
   */
  _planRoute(fromPos, target) {
    const mode = (config.navigation || {}).mode || 'auto';
    if (mode !== 'waypoints') {
      const b = this._ensureBrain();
      const grid = b ? b.navGrid : null;
      if (grid && grid.built) return grid.findRoute(fromPos, target);
      if (mode === 'grid') return { route: [], found: false, cost: Infinity, reason: 'the navigation grid is not built yet' };
    }
    return planWaypointRoute(fromPos, target);
  }

  _navNodeNear(pos) {
    // the live position itself: the grid planner snaps it to real walkable
    // space, the waypoint planner to its nearest node — no quantization lag
    // when approaching a moving body
    return { x: pos.x, y: pos.y, z: pos.z };
  }

  _nearestExteriorNav() {
    // nearest street-level node
    return nearestWaypoint({ x: this.position.x, y: 0.7, z: this.position.z });
  }

  _clearCommitment(silent) {
    if (!this._commitment) return;
    const kind = this._commitment.kind;
    if (kind === 'follow') this.memory.clearCommitment('follow');
    this._commitment = null;
    this._currentAction = null;
    this._pendingActivity = null;
    this.navigator.cancel();
    if (!silent) this._record('decision', 'observation', `${this.profile.name} dropped a commitment`);
  }

  // ---- own-view capture + visual inspection (package G) ----------------------

  /**
   * Capture this citizen's own view and ask the model to interpret it — the
   * image rides through the SAME inference scheduler (player-tier during a
   * conversation, an intentional decision otherwise), with a capture epoch so
   * a late description from a superseded capture never surfaces. The result is
   * an internal observation (memory + Observatory), never invented speech.
   */
  _captureAndInspect() {
    const b = this._ensureBrain();
    if (!b || typeof b.captureView !== 'function') return false;
    const img = b.captureView(this);
    if (!img) return false;
    this._captureId = (this._captureId || 0) + 1;
    const id = this._captureId;
    this._lastCapture = { id, t: this.tree.time, bytes: img.length, response: null };
    this._record('perception', 'observation', `${this.profile.name} captured its own view (${Math.round(img.length / 1024)} KB) for inspection`);
    const messages = buildMessages(this.profile, {
      observationText: this._observation ? this._observation.text : '',
      memoryContext: this.memory.toContext(),
      conversation: [],
      userMessage:
        '(You turned your view and captured what is directly in front of you — the attached image is exactly what your eyes see from your position and orientation. In one or two sentences, describe only what is actually visible in the image. Never invent what is not visible.)',
      imageUrls: [img],
    });
    const priority = this.convo.active ? 'player' : 'important';
    const prof = resolveProfile('simple');
    this._noteInference(prof, 'view inspection');
    const handle = b.queue.submit({
      npcId: this.profile.id,
      priority,
      messages,
      maxTokens: prof.maxTokens,
      temperature: prof.temperature,
      reasoning: prof.reasoning,
      onToken: () => {}, // internal: view descriptions are never public speech
    });
    handle.promise
      .then((text) => this._onCaptureResponse(text, id))
      .catch(() => {
        if (id !== this._captureId) return;
        this._record('llm', 'failure', `${this.profile.name}: view inspection failed`, 'failed');
      });
    return true;
  }

  /** The inspection response: dropped when a newer capture superseded it. */
  _onCaptureResponse(text, id) {
    if (id !== this._captureId) return; // stale: a newer capture took over
    if (text == null) {
      this._record('llm', 'observation', `${this.profile.name}: view inspection cancelled`, 'cancelled');
      return;
    }
    const raw = extractJson(text);
    const val = raw ? validateProposal(raw, {}) : null;
    const speech = val && val.ok ? val.proposal.speech : salvageSpeech(text);
    if (speech && speech.trim()) {
      if (this._lastCapture && this._lastCapture.id === id) this._lastCapture.response = speech.slice(0, 240);
      this.memory.addObservation(`I saw with my own eyes: ${speech.slice(0, 160)}`);
      this._record('perception', 'observation', `${this.profile.name} saw: "${speech.slice(0, 90)}" (its own captured view)`);
    } else {
      this._record('llm', 'failure', `${this.profile.name}: view captured but no interpretable description came back`, 'failed');
    }
  }

  // ---- background reasoning (rare, low priority) ---------------------------

  _backgroundReason() {
    const b = this._ensureBrain();
    if (!b || !this._observation) return;
    this._record('llm', 'belief', `${this.profile.name} is reflecting on the situation`);
    const prof = resolveProfile(classifyTurn('background', ''));
    this._noteInference(prof, 'background reflection');
    const reflection = {
      observationText: this._observation.text,
      memoryContext: this.memory.toContext(),
      conversation: [],
      userMessage: '(You are alone, with no one to talk to. Briefly reflect on whether you want to do something different. If you propose an action, it must be safe and physical. Keep speech empty-ish; this is internal.)',
      slim: prof.slim,
    };
    const messages = buildMessages(this.profile, reflection);
    // a reflection driven by a critical need is an IMPORTANT autonomous decision
    // (P3); the routine one is nonessential background cognition (P5)
    const priority = commitmentYields(this.needs) ? 'important' : 'background';
    const handle = b.queue.submit({
      albMessages: config.freeAlbEnabled && priority === 'background'
        ? buildMessages(this.profile, { ...reflection, memoryContext: '' }) : undefined,
      npcId: this.profile.id,
      priority,
      messages,
      maxTokens: prof.maxTokens,
      temperature: prof.temperature,
      reasoning: prof.reasoning,
      onToken: () => {},
    });
    handle.promise
      .then((text) => {
        if (text == null || this.convo.active || this.social.active || this._commitment) return;
        const raw = extractJson(text);
        const val = raw ? validateProposal(raw, {}) : null;
        if (val && val.ok) {
          // internal only: note it, and let a safe physical action through validation
          this._record('llm', 'belief', `reflection: "${(val.proposal.speech || '').slice(0, 80)}"`);
          if (val.proposal.speech) this.memory.addObservation(val.proposal.speech.slice(0, 120));
          if (val.proposal.actions.length && val.proposal.accepted !== false) this._executeProposal(val.proposal);
        }
      })
      .catch(() => {});
  }

  // ---- visuals / label / observatory ---------------------------------------

  _setState(s) {
    this._state = s;
  }

  _updateVisuals(dt, t) {
    // the body turns where it faces (Iteration 6: perception, looking and the
    // camera all read the same orientation)
    this.rotation.y = this.facing;
    // decide a visual state from mode + conversation
    let state = 'idle';
    if (this.convo.active) state = 'selected';
    else if (this.convo.pending || this.convo.streaming) state = 'thinking';
    else if (this.mode === 'follow') state = 'following';
    else if (this.mode === 'charge') state = 'charging';
    else if (this.mode === 'navigate') state = 'executing';
    else if (this._failFlash > 0) state = 'failed';
    if (this._failFlash > 0) this._failFlash = Math.max(0, this._failFlash - dt);
    this._state = state;

    if (this._light) {
      let energy = this._baseLightEnergy;
      let color = this._baseLightColor;
      if (state === 'thinking') energy *= 1.3 + Math.sin(t * 8) * 0.3;
      else if (state === 'charging') energy *= 1.4 + Math.sin(t * 6) * 0.4;
      else if (state === 'selected') energy *= 1.5;
      else if (state === 'following') energy *= 1.2;
      else if (state === 'failed') {
        color = '#ff4444';
        energy *= 1.6;
      }
      this._light.energy = energy;
      if (state === 'failed') this._light.color = '#ff4444';
      else if (this._baseLightColor) this._light.color = this._baseLightColor;
    }
    if (this._mesh) {
      const pulse = state === 'thinking' || state === 'charging' ? 1 + Math.sin(t * 7) * 0.06 : 1;
      this._mesh.scale.set(pulse, pulse, pulse);
    }
  }

  _publishState() {
    const b = this._ensureBrain();
    if (!b) return;
    const navTarget = this.navigator.currentWaypoint();
    b.observatory.setNpcState(this.profile.id, {
      id: this.profile.id,
      name: this.profile.name,
      role: this.profile.role,
      color: this.profile.color,
      pos: [Math.round(this.position.x * 10) / 10, Math.round(this.position.y * 10) / 10, Math.round(this.position.z * 10) / 10],
      location: this._here,
      locationName: this._here ? getLocation(this._here)?.name : 'the open street',
      personality: this.profile.traits,
      needs: { energy: r2(this.needs.energy), stress: r2(this.needs.stress), social: r2(this.needs.social), curiosity: r2(this.needs.curiosity) },
      goal: this.currentGoal,
      activity: this.currentActivity,
      mode: this.mode,
      // Iteration 6: the district clock and the schedule truth behind "work"
      clock: config.clock && config.clock.enabled ? clockText(this.tree.time) : null,
      onShift: this.profile.behavior.shiftHours ? this._onShift() : null,
      navTarget: navTarget ? [Math.round(navTarget.x), Math.round(navTarget.z)] : null,
      // Iteration 6 (H): which navigation serves this NPC, how long the route is,
      // and what its own perspective/knowledge/view-capture hold
      navMode: this._planMode(),
      routePoints: this.navigator.route ? this.navigator.route.length : 0,
      navStatus: this.navigator.status,
      navDestination:
        this._currentAction && this._currentAction.target
          ? this._currentAction.target +
            (getLocation(this._currentAction.target) ? ` (level ${getLocation(this._currentAction.target).level})` : '')
          : null,
      replan: this.navigator.lastReplanReason,
      facing: Math.round((this.facing * 180) / Math.PI),
      inference: this._lastInference || null,
      sensed: this._observation && this._observation.data.sensedNpcs ? this._observation.data.sensedNpcs.map((n) => n.name) : [],
      knownPlaces: this.memory.knownPlaceIds().length,
      visitedPlaces: this.memory.visitedPlaceIds(),
      toldPlaces: Object.values(this.memory.places)
        .filter((p) => p.source === 'told')
        .slice(-3)
        .map((p) => `${p.id} ← ${p.toldBy || '?'}`),
      capture: this._lastCapture ? { t: this._lastCapture.t, bytes: this._lastCapture.bytes, response: this._lastCapture.response } : null,
      commitment: this._commitment ? this._commitment.kind + (this._commitment.target ? `:${this._commitment.target}` : '') : null,
      conversation: this.convo.active,
      streaming: this.convo.streaming,
      provider: b.providerName,
      model: b.model,
      latency: b.client.lastLatency,
      lastAction: this.memory.actions.length ? this.memory.actions[this.memory.actions.length - 1] : null,
      recentObservations: this._observation ? this._observation.data.nearbyNpcs.map((n) => n.name) : [],
      queuePending: b.queue.pendingCount(),
      // Iteration 5: social + voice observability (state and evidence, never CoT)
      social: this.social.active
        ? {
            partner: this.social.partner ? this.social.partner.profile.name : null,
            phase: this.social.phase,
            turns: this.social.turns,
            reason: this.social.reason,
          }
        : null,
      voiceState: this._voice() ? this._voice().voiceState : null,
      overheard: this.memory.heard.slice(-2).map((h) => `${h.speaker}${h.distance != null ? ` (${h.distance} m)` : ''}: "${h.text.slice(0, 60)}"`),
      lastProposal: this._lastProposal || null,
    });
  }
}

function r2(v) {
  return Math.round(v * 100) / 100;
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

/** Shortest signed angle difference (radians). */
function angDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}