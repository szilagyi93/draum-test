import { Node3D, Input } from 'draum';

/**
 * The NPC Observatory: a developer-facing overlay (toggle with the observatory
 * action, default O). For every NPC it shows identity, position, location,
 * personality, needs, goal, activity, current action, navigation target,
 * commitment, recent observations, provider, model, inference latency and the
 * last validated action with its outcome — plus a chronological event timeline
 * that distinguishes player requests, observations, LLM proposals, validated
 * actions, physical execution, completion, failure and cancellation. It shows
 * concise decision summaries and observable evidence, never hidden reasoning.
 */
export class ObservatoryUI extends Node3D {
  ready() {
    this.visible = false;
    this.panel = document.getElementById('observatory');
    this._next = 0;
    if (this.panel) this.panel.style.display = 'none';
  }

  process() {
    if (Input.isActionJustPressed('observatory')) this.toggle();
    if (!this.visible) return;
    const t = this.tree.time;
    if (t < this._next) return;
    this._next = t + 0.25; // 4 Hz is plenty for a debug overlay
    this._render();
  }

  toggle() {
    this.visible = !this.visible;
    if (this.panel) this.panel.style.display = this.visible ? 'block' : 'none';
  }

  _render() {
    const brain = this.tree.find('Brain');
    if (!brain || !this.panel) return;
    const obs = brain.observatory;
    const states = Object.values(obs.npcState);

    const npcHtml = states
      .map((s) => {
        const needs = s.needs || {};
        const bar = (v) => `<span class="obs-bar"><span style="width:${Math.round((v || 0) * 100)}%"></span></span>`;
        const lat = s.latency ? ` ${Math.round(s.latency.predicted_ms || 0)}ms` : '';
        const soc = s.social
          ? ` · <b>socialising</b> with ${esc(s.social.partner || '?')} (${esc(s.social.phase || '')}, turn ${s.social.turns}: ${esc(s.social.reason || '')})`
          : '';
        const voice = s.voiceState ? ` · voice <b>${esc(s.voiceState)}</b>` : '';
        const prop = s.lastProposal
          ? `<div class="obs-row">proposal: "${esc(s.lastProposal.speech)}" intent ${esc(s.lastProposal.intent || '?')}${s.lastProposal.actions && s.lastProposal.actions.length ? ` · actions ${esc(s.lastProposal.actions.join(', '))}` : ''}${s.lastProposal.social ? ` · to ${esc(s.lastProposal.social)}` : ''}</div>`
          : '';
        const heard = s.overheard && s.overheard.length
          ? `<div class="obs-row">overheard: ${esc(s.overheard.join(' | '))}</div>`
          : '';
        // Iteration 6 (H): the derived-navigation truth, the perspective, the
        // knowledge and the view capture behind this citizen's behaviour
        const nav = s.navMode
          ? `nav→ ${s.navTarget ? s.navTarget.join(',') : '—'} via <b>${esc(s.navMode)}</b>${s.routePoints ? ` · ${s.routePoints} pts` : ''}${s.navStatus && s.navStatus !== 'idle' ? ` · ${esc(s.navStatus)}` : ''}${s.navDestination ? ` → ${esc(s.navDestination)}` : ''}${s.replan ? ` · <i>${esc(s.replan)}</i>` : ''}`
          : `nav→ ${s.navTarget ? s.navTarget.join(',') : '—'}`;
        const inf = s.inference
          ? `<div class="obs-row">inference: <b>${esc(s.inference.profile)}</b> · reasoning ${s.inference.reasoning ? 'on' : '<b>off</b>'} · ${s.inference.maxTokens} tok · ${esc(s.inference.what || '')}</div>`
          : '';
        const perspective = `<div class="obs-row">sees: ${esc((s.recentObservations || []).join(', ') || '—')}${s.sensed && s.sensed.length ? ` · senses: ${esc(s.sensed.join(', '))}` : ''}${s.facing != null ? ` · facing ${s.facing}°` : ''}</div>`;
        const knows = `<div class="obs-row">knows ${s.knownPlaces || 0} places${s.visitedPlaces && s.visitedPlaces.length ? ` · visited: ${esc(s.visitedPlaces.slice(-4).join(', '))}` : ''}${s.toldPlaces && s.toldPlaces.length ? ` · told: ${esc(s.toldPlaces.join(', '))}` : ''}</div>`;
        const cap = s.capture
          ? `<div class="obs-row">view capture t=${s.capture.t != null ? s.capture.t.toFixed(1) : '?'} · ${Math.round((s.capture.bytes || 0) / 1024)} KB${s.capture.response ? ` · "${esc(String(s.capture.response).slice(0, 70))}"` : ''}</div>`
          : '';
        return `<div class="obs-npc">
  <div class="obs-npc-h"><span class="obs-dot" style="background:${s.color ? s.color.core : '#fff'}"></span>${esc(s.name)} <em>${esc(s.role || '')}</em></div>
  <div class="obs-row">pos (${s.pos ? s.pos.join(', ') : '?'}) · ${esc(s.locationName || '')} · mode <b>${esc(s.mode || '')}</b></div>
  <div class="obs-row">activity: ${esc(s.activity || '')}${s.goal ? ` · goal: ${esc(s.goal)}` : ''}${s.clock ? ` · ${esc(s.clock)}${s.onShift === true ? ' · <b>on shift</b>' : s.onShift === false ? ' · off shift' : ''}` : ''}</div>
  <div class="obs-row">${nav} · commitment: ${esc(s.commitment || '—')}${soc}${voice}</div>
  <div class="obs-row">energy ${bar(needs.energy)} stress ${bar(needs.stress)} social ${bar(needs.social)} curiosity ${bar(needs.curiosity)}</div>
  ${perspective}
  ${knows}
  ${cap}
  <div class="obs-row">provider <b class="obs-${esc(s.provider || '')}">${esc(s.provider || '?')}</b>${s.model ? ` ${esc(s.model)}` : ''}${lat} · queue ${s.queuePending || 0}${s.conversation ? ' · <b>talking</b>' : ''}${s.streaming ? ' · <b>streaming</b>' : ''}</div>
  ${inf}
  ${prop}
  <div class="obs-row">last action: ${s.lastAction ? `${esc(s.lastAction.type)}${s.lastAction.target ? ' ' + esc(s.lastAction.target) : ''} <b class="obs-${esc(s.lastAction.outcome)}">${esc(s.lastAction.outcome)}</b>${s.lastAction.reason ? ` (${esc(s.lastAction.reason)})` : ''}` : '—'}</div>
  ${heard}
</div>`;
      })
      .join('');

    const events = obs
      .timeline({ limit: 26 })
      .map((e) => `<div class="obs-ev obs-src-${esc(e.source)}"><span class="obs-t">${e.t.toFixed(1)}</span> <b>${esc(e.npcId || 'sys')}</b> <i>${esc(e.category)}</i> ${esc(e.message)}${e.outcome !== 'n/a' ? ` <b class="obs-${esc(e.outcome)}">${esc(e.outcome)}</b>` : ''}</div>`)
      .join('');

    const vm = this.tree.find('Voice');
    const q = brain.queue;
    const active = q.activeRequest();
    const voiceSub = vm
      ? ` · voice ${vm.available ? 'up' : 'DOWN'}${vm.stats && vm.stats.interruptions ? ` · interruptions ${vm.stats.interruptions}` : ''}${vm.stats && vm.stats.lastTranscript ? ` · last heard "${esc(vm.stats.lastTranscript.slice(0, 40))}"` : ''}`
      : '';
    this.panel.innerHTML =
      `<div class="obs-h">NPC OBSERVATORY <span class="obs-sub">provider ${esc(brain.providerName)}${brain.model ? ' · ' + esc(brain.model) : ''} · queue ${q.pendingCount()}${active ? ` (active: ${esc(active.priority)}${active.npcId ? ' ' + esc(active.npcId) : ''})` : ''} · served ${q.stats.served} cancelled ${q.stats.cancelled} deferred ${q.stats.deferred || 0}${voiceSub} · O to close</span></div>` +
      `<div class="obs-cols"><div class="obs-npcs">${npcHtml}</div><div class="obs-timeline"><div class="obs-th">timeline</div>${events}</div></div>`;
  }
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}