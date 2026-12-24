# Abhijatri shortcuts for Linux, macOS and Windows. Run from this folder:  make help
# Needs: make, Node (npm), and either `uv` or a Python with the backend installed. `railway` only for PROD=1.
# Windows: install GNU make (e.g. `winget install ezwinports.make` or MinGW) and Git for Windows (its sh is used).
# Commands that touch the database use the local one by default; add PROD=1 to run them against production
# through the linked Railway project (railway run).

# --- per-OS settings ---
ifeq ($(OS),Windows_NT)
# Never WSL's bash (it cannot see Windows npm/uv/railway): use Git's sh (8.3 paths, no spaces). Falls back to sh in PATH.
SHELL := $(firstword $(wildcard C:/PROGRA~1/Git/bin/sh.exe C:/PROGRA~2/Git/bin/sh.exe) sh)
OPEN := cmd /c start ""
# Git's sh rewrites arguments such as /api/ into Windows paths; this switch turns that off.
export MSYS_NO_PATHCONV := 1
else
UNAME := $(shell uname -s)
ifeq ($(UNAME),Darwin)
OPEN := open
else
OPEN := xdg-open
endif
endif

ifeq ($(PROD),1)
RUN := railway run
else
RUN :=
endif

# `uv` when installed, otherwise the virtualenv in backend/.venv (either layout), otherwise python on PATH.
ifneq ($(shell command -v uv 2>/dev/null),)
PY := uv run --no-sync python
UVICORN := uv run --no-sync uvicorn
else ifneq ($(wildcard backend/.venv/Scripts/python.exe),)
PY := .venv/Scripts/python.exe
UVICORN := .venv/Scripts/python.exe -m uvicorn
else ifneq ($(wildcard backend/.venv/bin/python),)
PY := .venv/bin/python
UVICORN := .venv/bin/python -m uvicorn
else
PY := python
UVICORN := python -m uvicorn
endif

EMAIL ?=
ROLE ?= moderator
LIVE_API ?= https://abhijatri-backend.up.railway.app

# Private addresses (the staff dashboard's secret path) live only in private.local, which git ignores (*.local).
# Ask the dev team for them; never write them into a committed file. Format, one per line:
#   STAFF_PATH=<secret>        OPS_URL=<ops dashboard address>
-include private.local
STAFF_PATH ?=
OPS_URL ?=
NEED_OPS_URL = @test -n "$(OPS_URL)" || (echo "OPS_URL is not set: put OPS_URL=<ops dashboard address> in private.local (ask the dev team)." && exit 1)
NEED_STAFF_PATH = @test -n "$(STAFF_PATH)" || (echo "STAFF_PATH is not set: put STAFF_PATH=<secret> in private.local (ask the dev team; make staff-secret makes a new one)." && exit 1)

.PHONY: help backend frontend staff staff-open staff-live staff-bundle staff-secret list-staff superadmin moderator revoke-role bootstrap reset-mfa gmail-token test-mail test test-backend test-frontend test-staff test-records check-secrets hooks

help:
	@echo "make backend                         start the API on :8000 (local)"
	@echo "make frontend                        start the member app on :5173"
	@echo "make staff                           start the staff app (moderator + superadmin) on :5175"
	@echo "make staff-open                      open the LIVE staff dashboard at its secret address (needs private.local)"
	@echo "make staff-live                      local staff app using the PRODUCTION API (needs private.local; opens the browser)"
	@echo "make ops                             start the ops dashboard on :5174 (needs make backend; token in backend/.env)"
	@echo "make ops-open                        open the LIVE ops dashboard (needs OPS_URL in private.local; paste the production ops token)"
	@echo "make staff-bundle                    build the staff app into the API (served at the secret address after deploy)"
	@echo "make staff-secret                    print a new random STAFF_PATH (then set it on Railway and in private.local)"
	@echo "make list-staff [PROD=1]             who holds a staff role"
	@echo "make superadmin EMAIL=a@b.c [PROD=1] give that verified account the superadmin role"
	@echo "make moderator EMAIL=a@b.c [PROD=1]  give it the moderator role (must be a Verified Member)"
	@echo "make revoke-role EMAIL=a@b.c [PROD=1] remove its staff role"
	@echo "make bootstrap EMAIL=a@b.c [PROD=1]  first superadmin only (refused if one exists)"
	@echo "make reset-mfa EMAIL=a@b.c [PROD=1]  let a staff member enrol a new authenticator"
	@echo "make gmail-token                     get a new Gmail refresh token"
	@echo "make test-mail EMAIL=a@b.c           send a test email with the provider in backend/.env"
	@echo "make test                            run all three test suites; each run is stacked in Docs/Testing"
	@echo "make test-backend | test-frontend | test-staff   one suite (backend needs TEST_DATABASE_URL for integration)"
	@echo "make test-records                    rebuild Docs/Testing/Test-Cases.md and Test-Runs.md from the register"
	@echo "make check-secrets                   run CI's credential and binary-document check locally"
	@echo "make hooks                           run that check before every git push (once per clone)"

backend:
	cd backend && $(UVICORN) app.main:app --reload

frontend:
	cd frontend && npm run dev

staff:
	cd staff && npm run dev

staff-open:
	$(NEED_STAFF_PATH)
	@$(OPEN) "$(LIVE_API)/$(STAFF_PATH)/"

.PHONY: ops ops-open
ops:
	cd ops && npm run dev -- --port 5174

ops-open:
	$(NEED_OPS_URL)
	@$(OPEN) "$(OPS_URL)"

# Local page, production data: for signing in as the real superadmin or moderator. Change LIVE_API if the API host changes.

# The page opens at /<STAFF_PATH>/enter, which the production API answers with the staff gate cookie.
staff-live:
	$(NEED_STAFF_PATH)
	@echo "Staff app on localhost:5175 using $(LIVE_API). Close the window or press Ctrl+C to stop."
	@(i=0; while [ $$i -lt 60 ]; do curl -s -o /dev/null "http://localhost:5175/$(STAFF_PATH)/" && break; i=$$((i+1)); sleep 1; done; $(OPEN) "http://localhost:5175/$(STAFF_PATH)/enter" >/dev/null 2>&1) &
	@cd staff && STAFF_API_PROXY=$(LIVE_API) STAFF_PATH=$(STAFF_PATH) VITE_API_BASE_URL= npm run dev

# Build the staff dashboard for the API to serve at its secret address, then commit backend/app/staff_site and deploy.
# Asset paths are relative (--base=./), so the bundle names no address; it calls the API on its own origin.
staff-bundle:
	cd staff && VITE_API_BASE_URL= npm run build -- --base=./
	rm -rf backend/app/staff_site
	cp -r staff/dist backend/app/staff_site
	@echo "Bundled into backend/app/staff_site. Commit it and push; the API serves it at /<STAFF_PATH>/ (Railway variable)."

staff-secret:
	@cd backend && $(PY) -c "import secrets; print('STAFF_PATH=' + secrets.token_urlsafe(32))"
	@echo "Set it on Railway (service abhijatri-api) and in private.local; also STAFF_BASE_URL=$(LIVE_API)/<that path>. Changing it moves the page and signs every browser out of the gate."

list-staff:
	cd backend && $(RUN) $(PY) -m app.jobs.list_staff

superadmin:
	@test -n "$(EMAIL)" || (echo "Usage: make superadmin EMAIL=person@example.com [PROD=1]" && exit 1)
	cd backend && $(RUN) $(PY) -m app.jobs.grant_role --email $(EMAIL) --role superadmin

moderator:
	@test -n "$(EMAIL)" || (echo "Usage: make moderator EMAIL=person@example.com [PROD=1]" && exit 1)
	cd backend && $(RUN) $(PY) -m app.jobs.grant_role --email $(EMAIL) --role moderator

revoke-role:
	@test -n "$(EMAIL)" || (echo "Usage: make revoke-role EMAIL=person@example.com [PROD=1]" && exit 1)
	cd backend && $(RUN) $(PY) -m app.jobs.grant_role --email $(EMAIL) --role none

bootstrap:
	@test -n "$(EMAIL)" || (echo "Usage: make bootstrap EMAIL=person@example.com [PROD=1]" && exit 1)
	cd backend && $(RUN) $(PY) -m app.jobs.bootstrap_admin --email $(EMAIL)

reset-mfa:
	@test -n "$(EMAIL)" || (echo "Usage: make reset-mfa EMAIL=person@example.com [PROD=1]" && exit 1)
	cd backend && $(RUN) $(PY) -m app.jobs.reset_mfa --email $(EMAIL)

gmail-token:
	cd backend && $(PY) -m app.jobs.gmail_authorize

test-mail:
	@test -n "$(EMAIL)" || (echo "Usage: make test-mail EMAIL=person@example.com" && exit 1)
	cd backend && $(PY) -m app.jobs.send_test_email --to $(EMAIL)

# --- tests: every local run is stacked in Docs/Testing (register + run log); see tools/test-records/README.md ---
test: test-backend test-frontend test-staff

test-backend:
	cd backend && $(PY) -m pytest

test-frontend:
	cd frontend && npm test

test-staff:
	cd staff && npm test

test-records:
	cd backend && $(PY) ../tools/test-records/testrecords.py render

# --- the CI "security" job's credential check, run locally so a new PDF or Office file is caught before push ---
check-secrets:
	python3 .github/scripts/check_committed_secrets.py

hooks:
	git config core.hooksPath .githooks
	@echo "Installed: git push now runs .github/scripts/check_committed_secrets.py first."
