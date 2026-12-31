# Third-party and inherited-code notice

`@dsm93721/dsh-weiyang` is MIT-licensed; see [LICENSE](LICENSE).

## Inherited from Taihe 0.9.0

Portions of this package are adapted from `@dsm93721/dsh-taihe` version 0.9.0, also Copyright (c) 2026 DSM93721 under the MIT License:

- `lib/taihe/engine.js`, `store.js`, `schema.js` (as `schemas.js`), `core.js`, `inference.js`, `gist.js`, and `lib/taihe/verify/**`
- `test/taihe/**` (test harness and assertions adapted to the engineering tool set)

The original Taihe LICENSE is the MIT License with the same copyright holder as this package. The original `.dsh/taihe/sessions` ledger path and `TAIHE_*` compatibility error codes are retained only for old-record compatibility; this package does not import, require, or install `@dsm93721/dsh-taihe`.

## Vendored verifier kernels

`lib/taihe/verify/vendor/` contains MIT-licensed verifier kernels from `@dsm93721/dsh-superop` 0.24.0; see `lib/taihe/verify/NOTICE.md` and `lib/taihe/verify/vendor/LICENSE-superop.txt` for the upstream notice and license. The `inference:check` operation and all compatibility adaptations are original to the Taihe/Weiyang lineage.

## P/NP experiment laboratories

`lib/pnp/lab.js`, `lib/pnp/lfp.js`, and `lib/pnp/circuit.js` are adapted from the workspace-local experimental plugins `pnp-lab`, `pnp-lfp-lab`, and `pnp-circuit-lab` (previously marked `UNLICENSED` as private prototypes). The workspace owner requested their integration into this MIT-licensed engineering package; the integrated code and its compatibility/security adaptations are distributed under this package's MIT license. The original standalone directories remain in the workspace as historical source and are not required at runtime.

## Verification runner

`lib/verify/**` and `bin/weiyang-verify.js` are original to this package. They compose the existing deterministic check kernels and P/NP labs into declarative verification plans; they add no third-party runtime dependency.

## Method desk

`lib/method/**` and `docs/METHODS.md` are original to this package. They synthesize historical philosophical and engineering methods into curated method cards and deterministic selection/scaffolding. Historical claims are broad summaries, not critical editions; the method cards are design inferences, not historical adjudications. No third-party text is vendored there.

## Automatic environment context

`lib/env-context.js` and `test/env-context.test.mjs` are original to this package. They use DSH's public `systemPrompt.context()` registration and optional `tokenMeter`/`sessionProjections` services; no third-party code or credential storage is added.
