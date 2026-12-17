// Plasma City — AI configuration.
//
// Pure module (no draum/three/browser imports) so it can be imported by both the
// game and the Node integration tests. Every tunable the task asks to be
// configurable lives here; the game may override at runtime via setConfig().

export const config = {
  // --- LLM backend (project-local proxy -> Basalt) ---
  // Opt in only with a local gateway that enforces the free-only alias.
  freeAlbEnabled: false,
  proxyUrl: 'http://127.0.0.1:8731',
  model: '', // empty = let the proxy discover it from /v1/models
  maxTokens: 500, // generation cap (covers the model's reasoning + speech)
  temperature: 0.8,
  timeoutMs: 120000, // per-request client timeout (a reasoning model may think a while)
  healthIntervalS: 15, // how often the client re-checks backend health

  // --- inference profiles (Iteration 6): the reasoning budget per request kind ---
  // The development agent may reason; ordinary NPC conversation must not burn
  // reasoning tokens. Basalt (Qwen4) honours the standard chat-template switch
  // below; "reasoning: true" simply omits it (the model's default).
  inference: {
    reasoningOffParam: { chat_template_kwargs: { enable_thinking: false } },
    profiles: {
      // A1 instant: greetings, ordinary questions, short replies, NPC-to-NPC turns
      instant: { reasoning: false, maxTokens: 240, temperature: 0.8, slim: true },
      // A2 simple: everyday action decisions (follow me, sit down, go to the café…)
      simple: { reasoning: false, maxTokens: 320, temperature: 0.7, slim: false },
      // A3 complex: multi-step goals, ambiguity, conflicting commitments — bounded reasoning
      complex: { reasoning: true, maxTokens: 600, temperature: 0.8, slim: false },
    },
    defaultProfile: 'instant',
    // deterministic turn classification (game side, never the LLM):
    complexMinChars: 120, // a player message longer than this may need planning
  },

  // --- the NPC's own view camera (Iteration 6, package G): on-demand capture ---
  view: {
    enabled: true,
    size: 512, // square capture resolution
    fov: 70, // degrees
  },

  // --- navigation (Iteration 6): geometry-aware grid, waypoint fallback ---
  navigation: {
    mode: 'auto', // 'auto' = the derived grid once built, else the waypoint graph;
    // 'grid' = grid only (fail honestly when it is not built); 'waypoints' = the
    // hand-authored graph (the Iteration-5 compatibility fallback)
    cell: 0.6, // metres per grid column
    stepTol: 0.4, // max height change one step climbs (NPC stepHeight)
    buildBudget: 2500, // physics queries per tick while the grid builds
    dynamicObstacles: true, // re-probe around pushed crates/barrels on a cadence
    dynamicRefreshS: 1.5,
  },

  // --- inference scheduling ---
  queueMax: 8, // bounded queue; oldest background request is dropped past this
  oneActive: true, // a single generation at a time
  backgroundCooldownS: 90, // min seconds between two background (non-player) requests per NPC (Iteration 5: 25s flooded the queue on the real model)
  backgroundEnabled: true, // NPCs may reason about the world on their own (low priority)
  decisionIntervalS: 0.5, // utility brain re-decides at this staggered cadence
  stallWarnS: 10, // a submitted turn with no tokens this long gets a waiting diagnostic
  stallCancelS: 30, // ...and is then cancelled honestly: the conversation stays usable (ask again)

  // --- district clock (Iteration 6): game seconds -> district time ---
  clock: {
    enabled: true,
    startHour: 17, // the district starts at 17:00 (matches the default night look)
    minutesPerSecond: 2, // 1 real second = 2 district minutes: an hour passes in 30 s, a day in 12 min
  },

  // --- context bounds (never send the whole world) ---
  maxContextMessages: 8, // conversation turns kept in the prompt
  maxObservationLines: 24, // observation lines kept compact
  maxSpeechChars: 600, // a single NPC speech is capped

  // --- providers ---
  // 'auto' = use the real proxy when reachable; tests flip `mock` on.
  mock: false,

  // --- voice I/O (Iteration 5: local voice service, .tools/voice) ---
  voice: {
    url: 'http://127.0.0.1:8791', // project-local voice service (NOT the Neon District one on 8790)
    enabled: true, // master switch: voice on = mic + NPC speech; off = text-only
    micAutoOn: false, // open the mic automatically when a conversation starts
    sttLanguage: 'auto', // 'auto' (whisper detection) | 'en' | 'hu' — the UI can change it live
    sensitivity: 0.075, // barge-in RMS gate while an NPC is speaking (mic sensitivity)
    volume: 0.9, // NPC voice volume 0..1
    npcVoice: true, // NPC speech toggle
    audibleRadius: 22, // metres: NPC speech stays audible up to here, attenuated beyond
    rolloff: 1.1, // distance attenuation steepness for spatial audio
    healthIntervalS: 10, // voice-service health re-probe cadence
    maxSentenceChars: 240, // a single TTS sentence is capped
    // microphone pre-roll (Iteration 6, package C): mic history kept while the
    // NPC speaks. 12 frames ≈ 1 s (frames ≈ 85 ms) — covers the 300-500 ms the
    // first words of an interruption need, with margin. It is flushed to STT on
    // a confirmed barge-in AND when the NPC simply stops talking (quiet
    // overlap like "um, excuse me" must not lose its first syllable).
    prerollFrames: 12,
    prerollFlushOnResume: true,
  },

  // --- individual perception (Iteration 6): each NPC sees from ITS own perspective ---
  perception: {
    fovDeg: 120, // horizontal field of view
    range: 30, // metres: observation range
    nearbyRadius: 14, // metres: "nearby" for people and places (text)
    placeRadius: 16, // metres: landmarks reported in the observation
    proximitySense: 6, // metres: a body this close is sensed without line of sight
    sameFloorY: 3, // metres: |Δy| beyond this is another floor, not seen
    rayBudget: 8, // LOS raycasts per perception update, nearest first (staggered)
    movingDelta: 0.5, // metres moved since last sighting to count as "moving"
  },

  // --- NPC-to-NPC social autonomy (Iteration 5) ---
  social: {
    enabled: true,
    initiateThreshold: 0.68, // social need above which an NPC considers initiating
    initiateRange: 14, // metres: candidates farther than this are not approached
    approachRange: 2.3, // metres: close enough to hold a conversation
    pairCooldownS: 110, // min seconds between two conversations of the same NPC pair
    selfCooldownS: 55, // min seconds between two conversations of one NPC
    maxTurns: 6, // hard cap per conversation (alternating turns)
    maxActive: 1, // district-wide cap on simultaneous NPC-to-NPC conversations
    decideIntervalS: 2.0, // how often the social decision runs per NPC (staggered)
    overheardRange: 13, // metres: nearby NPCs overhear a conversation and remember it
    compatibilityFloor: 0.35, // personality compatibility below this = no initiation
  },

  // --- inference priority tiers (player > npc-to-npc > background) ---
  // ordering is fixed here; the queue reads it.
};

/** Override config at runtime (tests, or a future settings UI). */
export function setConfig(overrides) {
  if (overrides) Object.assign(config, overrides);
  return config;
}

/** Provider labels shown in the HUD / Observatory so a mock is never mistaken for the real model. */
export const PROVIDER = {
  BASALT: 'basalt',
  MOCK: 'mock',
  UNAVAILABLE: 'unavailable',
};