---
name: write-blog
description: Draft a portfolio blog post about this project as a Markdown file saved into the repo, ready for the user to copy to their portfolio site. Interviews the user for motivation and focus, then deep-dives into one chosen technical topic (auth, rate limiting, webhook, RLS, etc.) and produces a 600–900 word first-person post. Use ONLY when the user explicitly types "write-blog" or asks to "write a blog" / "write a portfolio post" about this project.
---

# write-blog

Turn what the user actually learned building this project into a tight, honest portfolio blog post. Each invocation produces ONE post focused on ONE technical topic — the interview picks that focus so the post has a spine instead of being a survey.

The output is a Markdown file in `blog/<slug>.md` at the repo root. The user copies it to their portfolio site themselves; don't try to publish or preview it.

## Workflow

1. Interview the user (three questions, one message).
2. Confirm the deep-dive topic if the user gave more than one, then ask the anecdote follow-up.
3. Deep-dive into the repo, scoped to that topic.
4. Draft the post using the section template below.

Do not skip the interview. The user's answers are the WHY, and without them the post reads like generated marketing copy — the exact thing this skill exists to avoid.

## Step 1 — Interview

Ask these three questions in a single message so the user can answer them all at once:

1. **Why did you build this project?** — motivation, itch, coursework, portfolio piece, whatever the honest answer is.
2. **What did you want to learn?** — skills, concepts, patterns they hadn't touched before.
3. **What are the main points to include?** — list them; we'll pick ONE to deep-dive on and the rest become brief callouts. Concise wins over comprehensive.

After they answer, if question 3 produced multiple points, confirm which ONE is the deep-dive:

> "You listed X, Y, and Z. Which one should be the actual deep dive — the section that teaches another dev something? The others get a sentence or two in 'Key technical decisions.'"

Don't proceed without a clear deep-dive topic. A post without a focus reads flat.

**Then, in a second message, ask the anecdote follow-up:**

> "One more before I draft — what's a specific scene, feeling, or line from building this you'd want in the post? A moment you remember, a phrase you say to yourself, something silly. Even one sentence is fine."

Splitting this off the analytical questions is deliberate. Bundled into the first message, users treat it as a fourth checklist item and answer generically. Asked after they've warmed up, they hand you the actual texture — self-quotes, cultural markers, physical details. That texture can't be reverse-engineered from repo grep and is the difference between "I built it because tracking is hard" and the user's own voice.

## Step 2 — Deep-dive research

Before writing, gather grounded context so the post contains real details, not vibes. Focus reading on the deep-dive topic, but do a quick scan of the rest so tech stack and framing are accurate.

**Always read:**
- `package.json`, `requirements.txt`, `fly.toml`, `next.config.*` — tech stack and deploy target
- `README.md`, `CLAUDE.md`, `PLAN.md` if present — project intent and roadmap
- `git log --oneline -30` — timeline of what got built, in what order

**Scoped to the deep-dive topic:**
- Grep for the concept (e.g., "rate limit", "csrf", "webhook", "RLS") to find the files
- Read those files, including comments — the *why* often lives inline
- Look at the commit that introduced the feature: `git show <sha>` — commit messages often explain reasoning the code alone doesn't

If the topic is security-related, name the specific attack it defends against and the specific mitigation used ("double-submit cookie pattern for CSRF" beats "we added CSRF protection"). Precision is what makes a portfolio post read technical instead of hand-wavy.

If any detail is unclear, ask the user rather than guessing. A wrong technical claim on a portfolio post is worse than a slightly shorter one.

## Step 3 — Draft the post

Save to `blog/<slug>.md` at repo root. Create the `blog/` directory if it doesn't exist.

Pick a slug from the deep-dive topic — kebab-case, ≤6 words, specific:
- Good: `cookie-based-auth-overhaul.md`, `sliding-window-rate-limits.md`
- Bad: `my-first-project.md`, `learnings.md`

### Frontmatter

Use this exact set — sensible defaults for a junior-dev portfolio (Astro/Next MDX both parse it):

```yaml
---
title: "Post title — sentence case, ≤70 chars"
slug: "kebab-case-slug"
date: "YYYY-MM-DD"
description: "One-line hook, 120–160 chars. Used as excerpt on the blog index."
tags: ["nextjs", "fastapi", "supabase"]
draft: false
---
```

- Use today's date.
- Tags: 3–5, lowercase, framework/topic specific (`csrf`, `rate-limiting`, `telegram-bot`, `supabase-rls`) — not generic ones like `web-dev` or `coding`.

### Section template

Use these exact H2 headings unless the user overrides:

```markdown
## Why I built this
## What I wanted to learn
## How I built it
## Key technical decisions
## What's next
```

**Word budget** (rough, not strict):

| Section | Words | Purpose |
|---|---|---|
| Why I built this | 80–120 | The honest motivation. |
| What I wanted to learn | 60–100 | The skills/concepts they hadn't touched. |
| How I built it | 150–200 | Architecture and stack in prose, not a bullet dump. |
| Key technical decisions | 250–350 | **The deep dive.** One topic, explained enough that another dev learns something. |
| What's next | 60–100 | Honest about what's incomplete; things on `PLAN.md`. |

Total: **600–900 words**.

## Voice

**First person, conversational, humble, passionate.** The reader is another developer, possibly a recruiter — you're not selling, you're sharing.

- Use "I" and contractions. "I picked X because…" not "The choice of X was motivated by…"
- Show reasoning, not just outcomes. "I first tried Y, but hit Z, so I moved to X" beats "I used X."
- Admit gaps. "I haven't shipped RLS yet — that's next" beats pretending it's done.
- **Show don't tell.** Instead of "I learned a lot about CSRF," name the actual mechanism: "I learned that a same-origin check plus a double-submit cookie catches almost everything without needing per-form tokens."
- **Preserve the user's own phrases from the interview verbatim** — local idioms, self-mockery, code-switching, informal cadence, physical details (a food name, a habit, a place). If they said "PLEASE HONG SHENG" or "$7 lunch" or "chicken_rice", those exact tokens go in the draft unchanged. Polishing them into generic writing is the failure mode.
- **Frame the deep dive as a discovery arc, not a lecture.** Prefer "As I read up on X, I kept running into Y and Z" over "Y is when an attacker does Z." The reader should feel they're learning alongside the writer. Reuse a phrase from the anecdote answer as the bridge into the deep dive if it fits.

**Phrases to avoid** — these are AI-blog tells and immediately flatten the voice:
- "in today's fast-paced world", "leveraged", "robust", "seamless", "cutting-edge", "delve into"
- "It's important to note that…", "At the end of the day…"
- Tricolons and em-dash rhythms used for emphasis ("fast, reliable, and secure") — they read as generated.

## Code in the deep-dive

For the "Key technical decisions" section, one short code block (≤15 lines) is worth ten sentences. Pull it directly from the repo so it's real. Prefer:

- A schema (`CREATE TABLE …`)
- A middleware function signature + 2-line body
- A curl request showing what fails and what should

Skip code that's just boilerplate (imports, decorators, config). If a code block doesn't teach something on its own, drop it and describe the idea in prose.

## After writing

Print the file path so the user can find it fast. Don't open a preview, run a build, or try to publish — the file is a draft for the user to copy over.

Before handing the file back, do a quick self-check:
- Every technical claim traceable to a file you actually read? If not, remove it or ask the user to confirm.
- Word count within 600–900? If way over, tighten "How I built it" first — it's the section that bloats.
- Any of the phrases-to-avoid slipped in? Rewrite them.
- Does the deep-dive section teach something specific, or does it just describe? If the latter, add the one detail that turns description into insight (a number, a failure mode, a comparison to what didn't work).
- Does "Why I built this" contain at least one concrete scene, self-quote, or physical detail (an object, a place, a habit, a food)? If it opens with "Every X felt like Y" or similar abstract framing, rewrite it with a phrase from the anecdote answer.
- Does the deep-dive open as discovery ("as I read up on X, I kept running into Y") rather than a textbook definition of the attack/pattern? If it opens like a lecture, rewrite the first paragraph.
