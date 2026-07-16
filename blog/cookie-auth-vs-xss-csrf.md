---
title: "Cookie-based auth in Next.js — killing XSS and CSRF in a personal expense tracker"
slug: "cookie-auth-vs-xss-csrf"
date: "2026-07-09"
description: "Why I moved from localStorage tokens to httpOnly cookies, and how the same-origin + double-submit combo defends the mutation surface of a Next 16 + FastAPI app."
tags: ["nextjs", "fastapi", "supabase", "csrf", "xss"]
draft: false
---

## Why I built this

As every semester begins, I always tell myself: "This sem is the sem, I keep track of ALL my expenses, so I can plan my financials better in the future! PLEASE HONG SHENG!" And yet, every expense tracker in the app store that I've tried just felt like too much work. Open the app, tap "add", pick a category from a dropdown, type the amount, type a description, hit confirm. By the time I'd done all that, I'd already talked myself out of logging the $7 lunch.

Therefore, I wanted a functionality where I could send a one-liner text to someone / something and it would help me keep track of my expenses, plus point if the messaging platform was one that I frequently used. So the first version was just a Telegram bot: `/food 6.30 chicken_rice` from the messenger, a webhook on FastAPI, row inserted in Supabase. I built it as a proof of concept, yet surprisingly, I actually used it every day because of how convenient it was. Whenever I replied a friend's inbox on Telegram, I would see the "Expenses_Bot" pinned at the top of my conversations, constantly serving as a reminder to log that meal or log that shopping spree last Sunday. That's when the project stopped feeling like a throwaway POC — if a rough Telegram bot hooked to a backend + database was already changing my own habit, it was worth building it out properly: a web dashboard for end-of-day analytics, and the security posture to match if I ever wanted to open it up to friends. Everything after that first commit was learning how to make a solo-built app actually safe to host.

## What I wanted to learn

The Telegram side taught me webhooks and FastAPI over a couple of weekends. What I hadn't touched before was the boring, load-bearing stuff: proper auth beyond "store the JWT in localStorage," multi-tenant Postgres with Row-Level Security, distributed tracing across two services, rate limiting that actually works under a distributed deploy, and containerizing the backend for Fly.io. Most of these are the things a coursework project never forces you to get right.

Auth was where I started — because getting it wrong is the fastest way to leak everyone's data. As I read up on how to actually harden a login session, I kept running into the same two names: **XSS** and **CSRF**. Two attacks I'd heard mentioned in lectures but never actually defended against in a real project. The rest of this post is basically the summary of what I figured out and how it ended up in the codebase.

## How I built it

The stack ended up as **Next 16** (React 19) on Vercel for the web app, **FastAPI 0.115** on Fly.io for the API and Telegram webhook, and **Supabase** for Postgres + auth. Sentry catches errors and traces across both. Upstash Redis backs the rate limiter. Everything is a monorepo with a `frontend/` and `backend/` folder.

The web dashboard doesn't talk to the FastAPI backend directly. Instead, browser → Next.js route handlers → (Supabase or FastAPI). This "Next as proxy" pattern is the whole reason cookie auth is even viable — the browser only ever sees my own origin, so I can lock cookies to `sameSite: 'strict'` and the FastAPI backend never has to reason about CORS credentials.

Every mutating route (`POST`, `PUT`, `DELETE`) inside `frontend/src/app/api/**` runs the same two guards before touching Supabase: an origin check and a CSRF check. That's the piece worth explaining.

## Key technical decisions

**Cookie-based auth, and the two attacks that made me pick it.**

My first instinct was the thing every tutorial does: log in, get a JWT back, stash it in `localStorage`, attach it to every fetch as a `Bearer` header. Clean, obvious, and the exact pattern XSS eats for breakfast.

The way XSS finally clicked for me wasn't the injected `<script>` tag itself — it was realizing that once *any* attacker JS runs on my page, it has the exact same powers my own code does. It can read `localStorage`. It can call my own API routes. One unsanitized markdown render, one compromised npm dep, one `dangerouslySetInnerHTML` I forgot about, and that's the whole session posted to `attacker.com` before I've noticed anything is wrong.

So the token needed to live somewhere JavaScript literally couldn't reach. That's what `httpOnly` cookies are for — the browser holds them, sends them automatically, but refuses to hand them to any script on the page. XSS can still ruin my day in other ways (a fake login form, a keylogger on the password field), but it can't lift the token anymore.

Then I hit the second problem, which I honestly didn't see coming. Cookies get sent automatically on *every* request to my origin — including requests triggered by pages I didn't write. An attacker builds a page that auto-submits a form to `myapp.com/api/expenses`, the victim visits it, and their browser cheerfully attaches the session cookie. The request looks legitimate to my backend because, from the cookie's perspective, it is. That's CSRF, and it's basically the price you pay for moving the token where the browser manages it.

The fix I landed on is two layers, because one layer felt too clever to trust on its own.

```ts
// Layer 1: Origin header. Browsers always send it on mutations
// and cannot be spoofed from an attacker's page.
export function assertSameOrigin(request: NextRequest): NextResponse | null {
  const origin = request.headers.get('origin')
  if (!origin) return NextResponse.json({ error: 'Missing origin' }, { status: 403 })
  if (!allowedOrigins().has(origin)) {
    return NextResponse.json({ error: 'Bad origin' }, { status: 403 })
  }
  return null
}
```

The Origin check alone kills the textbook CSRF flow — the attacker's page has an `attacker.com` origin, my allowlist only knows about mine. But I didn't want one header to be the whole defense, so on top of it I use a double-submit cookie: on login I set a *non-httpOnly* `csrf_token` cookie with 32 random bytes. The client is *supposed* to read that one, echoes it back as an `X-CSRF-Token` header on every mutation, and the server confirms header equals cookie. An attacker page can still fire the request, but it can't read the cookie to build the header, so the check fails.

The last piece I picked up on was cookie hardening — the settings that quietly do a lot of the work. `sameSite: 'strict'` means the browser won't send the cookie on cross-site navigations at all, which turns off half of CSRF at the browser layer before my code ever runs. `secure: true` in production so it never travels over plain HTTP. And path scoping: the access token is scoped to `/api`, but the refresh token is scoped narrower to `/api/auth`. That last one felt paranoid until I thought about it — the refresh token is the long-lived one, so I want it to appear on exactly one endpoint (`/api/auth/refresh`) and nowhere else. If I ever ship a bug in a random `/api/expenses` handler that logs headers or leaks cookies, the refresh token simply isn't in that request to leak.

**Callouts** — three other decisions I'd cover in longer posts. **RLS**: I install a per-request Supabase client with the user's JWT via a Python `ContextVar`, so Postgres itself enforces `auth.uid() = user_id` on every row read — application bugs can't leak another tenant's data. **Distributed tracing**: `@sentry/nextjs` on the front, `sentry-sdk[fastapi]` on the back, with `sentry-trace` and `baggage` headers propagated on every proxy call — a single error surfaces as one waterfall across both services. **Rate limits**: Upstash sliding-window at 5 login attempts per 15 minutes, keyed by IP + email so an attacker can't lock a user out by hammering their address.

## What's next

The auth surface feels solid but the app doesn't. Still on the list: a trash view with a 30-day soft-delete purge cron, a Content Security Policy header composed with `withSentryConfig`, and Cloudflare in front of Vercel for DDoS + a Telegram-IP allowlist on the webhook. Nothing here is a "learn a new concept" task — it's execution — but that's the point. I picked this project so the boring parts had to get done.
