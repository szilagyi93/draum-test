# Plasma City NPC dialogue and routing

## Player interaction

Use F near a citizen on the same level with an unobstructed view. The existing text and voice UI both submit to PlasmaNPC. Try “Kérlek, kövess engem!”, “Állj meg!”, “Gyere ide!” and “Elmennél a piacra?”. The local model can decline. A recognized short request sends the proposed action to the model as a hint. Only an explicit boolean acceptance with agree or guide can activate that hint. The normal shape, knowledge, reachability and execution checks still apply. The character waits for the full response before voicing a commitment for these turns. An accepted stop waits 30 game seconds. Close dialogue to release the player priority gate and allow a requested directions conversation to begin.

Other utterances keep the conversational and structured action path. As before, spoken text is model output, not proof of arrival. Inspect movement events in the Observatory (O). Navigation uses the collision grid when ready, otherwise the existing waypoint planner.

## Optional background gateway

The default is local only. No gateway implementation, credentials or provider quotas are bundled. The Makefile references local proxy and voice scripts in the ignored .tools directory. A Git checkout alone does not provision them.

Set freeAlbEnabled in scripts/ai/config.js to true only with a trusted local ALB implementing this proposed contract. The browser POSTs to http://127.0.0.1:8090/v1/chat/completions with model free-only, stream false, messages, max_tokens and temperature. The gateway must permit the game origin, enforce free-only routing and reject unsupported models or exhausted quotas. It must never map the alias to a paid fallback. Provider credentials stay on the gateway. The client cannot verify provider invoices.

Only ordinary social and background turns supply the reduced message set. It includes the character profile, current observations and the conversation prompt with the latest social line. NPC speech may paraphrase earlier events. Full history, private memory context, player interactions, player-requested directions, urgent decisions and vision stay local. The ALB response must contain choices[0].finish_reason equal to stop and message.content containing a valid game proposal. Transport failures, HTTP errors, malformed replies, gateway refusal or an 8 second timeout allow one local attempt before delivery. A valid in-character refusal is a decision, not a transport failure. Cancellation prevents fallback. Local streaming is never retried. The bounded single queue prioritizes the player and pauses lower tiers during player conversation. No extra local model process is required.

## Verification

Run draum check and draum playtest in a provisioned game directory. The new playtests/npc-routing.test.js includes deterministic model agreement, scheduling and gateway cases. Use a real local Qwen session separately to measure language quality, first audible speech and action completion. Compare game frame times, CPU voice service timings and model VRAM/latency independently. A passing mock does not measure them.
