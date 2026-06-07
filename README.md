# Outreach pipeline

One seed domain in, personalized cold emails out. No manual steps in between,
with an interactive review before anything sends.

```
seed domain
  -> Ocean.io      lookalike companies
  -> Prospeo       decision makers, LinkedIn URLs, verified work emails
  -> Gemini (ADK)  a personalized email per contact
  -> Brevo         send
```

Prospeo runs in two steps: a search returns decision makers with masked emails,
then an enrich call reveals the verified work address for each one. The
copywriting stage is a Gemini agent built with the Google Agent Development Kit
(`@google/adk`). It keeps a session per contact, so in the review step you can
hand it feedback ("shorter", "lead with the cost angle") and it rewrites the
email with the earlier draft still in context. The data stages are plain typed
API clients, since they are deterministic calls that do not need an LLM.

## Setup

```
bun install
cp .env.example .env   # then fill in the keys
```

Keys come from each tool's dashboard. Ocean.io needs a company email on the
domain you own.

Brevo is the only optional one. Leave its keys blank and the pipeline still runs
end to end: it previews every email in the terminal, asks for your approval, and
then saves the approved ones as draft `.eml` files instead of sending. To turn on
real sending, just fill in the three Brevo keys in `.env`:

```
BREVO_API_KEY=...
BREVO_SENDER_NAME=...
BREVO_SENDER_EMAIL=...
```

With those set, the same run sends through Brevo after you confirm.

## Run

```
bun run src/index.ts                 # prompts for a domain, then walks you through
bun run src/index.ts paddle.com      # build, review, confirm, send or save drafts
bun run src/index.ts paddle.com --dry-run   # build and preview, save drafts, never send
bun run src/index.ts paddle.com --yes       # skip the review, approve every draft
```

In the review step you see each email in the terminal and can send it, skip it,
edit the subject, or ask the agent to revise it. Approved emails go out through
Brevo when its keys are set; otherwise each one is written to `drafts/` as its own
`.eml` file, ready to open or send by hand. When emails actually send, a JSON log
of the run lands in `runs/`.

Useful flags: `--limit`, `--per-domain`, `--seniorities a,b`, `--concurrency`,
`--no-cache`, `--refresh`.

## Layout

```
src/
  index.ts            CLI, interactive review, sending
  pipeline.ts         wires the stages with caching and bounded concurrency
  config.ts           env into typed config
  http.ts             fetch wrapper with retry/backoff on 429 and 5xx
  cache.ts            file cache so reruns do not burn credits
  concurrency.ts      bounded parallel map
  ui.ts               clack reporter and views
  report.ts           .eml drafts and JSON run log
  stages/ocean.ts     lookalike companies
  stages/prospeo.ts   decision makers and verified emails
  stages/brevo.ts     sending
  agent/copywriter.ts ADK agent that writes and revises the copy
```

## Resilience

A company with no contacts, a contact with no email, or a single failed call
gets skipped, not crashed, and the run keeps going. Contacts are de-duplicated by
LinkedIn URL. Read responses are cached on disk, so a second run on the same
domain spends no credits. Rate limits and transient 5xx responses retry with
backoff that respects `Retry-After`. Per-domain and per-contact limits live in
`.env` and on the CLI to keep credit use predictable.
