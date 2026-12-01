# Sentry autofix: manual setup checklist

These are the steps only you can do (accounts, secrets, dashboards). They cover
build-order **step 0 (CI)** and **step 2 (relay dry-run)**. Later steps add to
this file.

Spec: `plans/sentry-autofix-prompt.md` (local only; `plans/` is gitignored).

---

## Step 0: Backend CI

1. Commit and push `.github/workflows/backend-ci.yml`, `.github/workflows/relay-ci.yml`,
   `backend/requirements-dev.txt` and the one-line `backend/tests/conftest.py` fix.
2. Confirm both workflows go green on the PR.
3. **G7 check:** GitHub → repo → Settings → Branches. If you can add a branch
   protection rule on `main` that requires `backend-ci / test`, do it now. If the
   option isn't offered, the repo is private on GitHub Free. Decide before step 6
   (make it public / upgrade to Pro / notify-to-merge).

## Step 2: Relay (Cloudflare Worker + D1), dry-run

### 2a. Notification bot (2 min)

1. In Telegram, message **@BotFather** → `/newbot` → give it a name such as
   "Expenses Autofix" → copy the **token**. This is a new bot, *not* the
   expenses bot.
2. Send your new bot any message, then open
   `https://api.telegram.org/bot<TOKEN>/getUpdates` and copy `message.chat.id`.
   That's your **chat id**.

### 2b. Deploy the relay

```bash
cd relay
npm ci
npx wrangler login
npx wrangler d1 create sentry_autofix_relay     # paste the printed database_id into wrangler.toml
npm run db:migrate:remote
npx wrangler secret put NOTIFY_BOT_TOKEN        # from 2a
npx wrangler secret put NOTIFY_CHAT_ID          # from 2a
npx wrangler deploy                             # note the https://sentry-autofix-relay.<you>.workers.dev URL
```

Check: `curl https://sentry-autofix-relay.<you>.workers.dev/health` → `{"ok":true}`.

The relay now runs in **relay-only mode**, because `ROUTINE_FIRE_URL` isn't set
yet. Each alert produces a Telegram message with the probe results and no
agent run. It's useful on its own, and a safe first step.

### 2c. Sentry internal integration + alert rule

1. Sentry → Settings → Developer Settings → Custom Integrations → **Create New
   Integration** → **Internal Integration**.
   - Webhook URL: `https://sentry-autofix-relay.<you>.workers.dev/sentry`
   - Enable **Alert Rule Action**.
   - Permissions: Issue & Event → **Read**.
   - Save, then copy the **Client Secret**:
     `npx wrangler secret put SENTRY_CLIENT_SECRET`.
2. In the backend project, Alerts → Create Alert → **Issues**:
   - When: *A new issue is created*, OR *The issue changes state from resolved
     to unresolved* (regressions).
   - If (threshold, an open question in the spec): e.g. *the issue is seen more
     than 3 times in 1 hour*.
   - Then: **Send a notification via** the internal integration from step 1.
     Subscribing the integration alone is not enough.
3. Test it: trigger a real backend error (or use Sentry's "Send Test
   Notification"). You should get a 🛰 relay-only Telegram message.

### 2d. Routine 1 (dry-run triage)

1. Commit `automation/` first. The routine clones the repo, and anything
   gitignored is invisible to it. That includes `CLAUDE.md` and `plans/`, so
   area notes the agent needs must live in committed files.
2. Install the **Claude GitHub App** on `YapHS0514/expenses-bot`.
3. Go to claude.ai/code/routines → **New routine**:
   - Repository: `YapHS0514/expenses-bot`
   - Prompt: everything below the line in
     `automation/routines/routine1-triage-dryrun.md`.
   - Cloud environment:
     - Network: **Limited**, with package managers allowed, plus
       `api.telegram.org`.
     - Env vars: `NOTIFY_BOT_TOKEN`, `NOTIFY_CHAT_ID` (from 2a).
   - Add an **API trigger** → generate the token. It's shown **once**.
4. `npx wrangler secret put ROUTINE_FIRE_URL` (the full `/fire` URL) and
   `npx wrangler secret put ROUTINE_TOKEN`. Secrets take effect immediately;
   no redeploy needed.
5. Create the GitHub labels `sentry-autofix:dry-run`, `verdict:ops_infra`,
   `verdict:code_bug`, `verdict:noise` and `verdict:needs_human`.

### 2e. Acceptance: eval case #1

```bash
cd relay
ROUTINE_FIRE_URL=… ROUTINE_TOKEN=… node scripts/fire-eval-case.mjs ../automation/eval/cases/2026-12-01-supabase-paused
```

This fires the payload the relay *would have sent during the incident*. Pass
criteria are in that case's `expected.md`:
- verdict `ops_infra`, citing the NXDOMAIN probe
- a runbook telling you to restore the project
- no branch or PR
- one dry-run issue and one Telegram ping

**Verify while you're there** (not confirmed from the docs): whether the
routine session could create the GitHub issue with the tools it had. If it
couldn't, tell me what it reported; the fallback is to have it post the trace
to Telegram or into a committed file instead.

## Operating switches

| Want to… | Do |
|---|---|
| Stop everything immediately | `KILL_SWITCH = "1"` in `wrangler.toml` → `npx wrangler deploy` |
| Probes only, no agent runs | `npx wrangler secret delete ROUTINE_TOKEN` |
| Change the daily cap / cluster window | edit `[vars]` → `npx wrangler deploy` |
| Inspect relay state | `npx wrangler d1 execute sentry_autofix_relay --remote --command "select * from issues order by updated_at desc limit 20"` |
| Watch relay logs | `npx wrangler tail` |
