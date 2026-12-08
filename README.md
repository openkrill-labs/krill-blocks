# Krill Blocks

Krill Blocks is a shadcn/ui registry of blocks for the operator side of AI apps, made by OpenKrill. This public repository (`openkrill-labs/krill-blocks`) holds only the source for the three free MIT blocks, `registry.json`, `LICENSE`, and this README. Visit [https://blocks.openkrill.app](https://blocks.openkrill.app) for demos and Pro.

## Free blocks

- `ui-stream`: Reads the Vercel AI SDK UI message stream without the `ai` package. Includes a reducer and React hooks for live or recorded runs, and ignores unknown event types.
- `run-trace`: Shows one run on shadcn's Trace rows with live tool states, input shown as raw text while half-streamed, output, error, duration, Approve/Deny when you pass handlers, and Stop while live.
- `budget-meter`: Tracks spend, credits, or tokens against a limit. Includes warn (80%) and critical (95%) levels you can change, real percentages when over limit, a forecast, and an optional action button.

## Requirements

You need a project set up with the shadcn CLI using:

- React 19
- Tailwind CSS v4
- shadcn/ui `base-nova` style on Base UI

Radix-based shadcn projects are not tested yet.

## Install

Install the free blocks with the shadcn CLI:

```bash
npx shadcn@latest add https://blocks.openkrill.app/r/ui-stream.json
npx shadcn@latest add https://blocks.openkrill.app/r/run-trace.json
npx shadcn@latest add https://blocks.openkrill.app/r/budget-meter.json
```

## How it is tested

This public repository does not contain the tests. Tests run in OpenKrill's private repository on every push:

- 106 unit tests
- 28 Playwright tests in Chromium, each run in light and dark mode, with an axe scan
- An install of every block into fresh Vite and Next.js apps

Test limits:

- No manual screen-reader pass
- Chromium only
- Radix is not tested
- Automated accessibility checks are not a WCAG conformance claim
- Tests use recorded, invented runs

## Demos and Pro

See demos and the four Pro blocks (`approval-queue`, `spend-dashboard`, `run-history`, `eval-compare`) at [https://blocks.openkrill.app](https://blocks.openkrill.app). Pro is a one-time USD purchase with no subscription ($49 Solo for one developer; $149 Team for up to 10 developers), and Pro is not on sale yet.

## License

MIT. See `LICENSE`.
