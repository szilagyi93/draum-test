# PLASMA CITY — project-local commands (Iteration 5).
#
# Everything here owns its own processes: PIDs live in .draum/run/, ports are
# this project's (voice 8791, proxy 8731). Nothing touches the Neon District
# services (voice 8790), Basalt (8080) or any unrelated process.

SHELL := /bin/bash
VOICE_PORT ?= 8791
PROXY_PORT ?= 8731
export VOICE_PORT PROXY_PORT

.PHONY: help setup voice-start voice-stop proxy-start proxy-stop health check test test-voice dev fixtures status

help:
	@echo "  make qwen4        run the tracked Qwen4 bridge in foreground (Node 22)"
	@echo "PLASMA CITY commands:"
	@echo "  make setup        install the voice venv + prepare models (once; idempotent)"
	@echo "  make voice-start  start the local voice service (port $(VOICE_PORT), detached)"
	@echo "  make voice-stop   stop ONLY this project's voice service"
	@echo "  make proxy-start  start the LLM proxy -> Basalt (port $(PROXY_PORT))"
	@echo "  make proxy-stop   stop ONLY this project's LLM proxy"
	@echo "  make health       check voice service + proxy + Basalt"
	@echo "  make check        draum check (scenes, scripts, shaders, repeatability)"
	@echo "  make test         draum playtest (all regression tests)"
	@echo "  make test-voice   real voice-service integration test (needs voice-start)"
	@echo "  make dev          draum dev — play it live (studio: http://127.0.0.1:3090)"
	@echo "  make fixtures     regenerate the STT audio fixtures (needs voice-start)"
	@echo "  make status       what is running (PIDs, ports)"

setup:
	bash .tools/voice/setup.sh

voice-start:
	bash .tools/voice-start.sh

voice-stop:
	bash .tools/voice-stop.sh

proxy-start:
	bash .tools/proxy-start.sh

proxy-stop:
	bash .tools/proxy-stop.sh

health:
	@echo "voice service:"; curl -s -m 3 http://127.0.0.1:$(VOICE_PORT)/health | head -c 220; echo; \
	echo "llm proxy:";    curl -s -m 3 http://127.0.0.1:$(PROXY_PORT)/health | head -c 220; echo; \
	echo "basalt:";       curl -s -m 3 http://127.0.0.1:8080/v1/models | head -c 160; echo

check:
	draum check

test:
	draum playtest

test-voice:
	node .tools/voice-integration-test.mjs

dev:
	draum dev

fixtures:
	.tools/voice/.venv/bin/python .tools/voice/make-fixtures.py

status:
	@for f in .draum/run/voice.pid .draum/run/llm-proxy.pid; do \
	  if [ -f $$f ] && kill -0 $$(cat $$f) 2>/dev/null; then echo "$$f: running (pid $$(cat $$f))"; else echo "$$f: not running"; fi; \
	done
	@ss -tln 2>/dev/null | grep -E ':(3090|8731|8791) ' || true
.PHONY: qwen4
qwen4:
	node tools/qwen4.mjs
