# Third-party and inherited-code notice

`@dsm93721/dsh-weiyang-engineering` is MIT-licensed; see [LICENSE](LICENSE).

## Inherited from Taihe 0.9.0

Portions of this package are adapted from `@dsm93721/dsh-taihe` version 0.9.0, also Copyright (c) 2026 DSM93721 under the MIT License:

- `lib/taihe/inference.js` (the `inference:check` formal checker)
- `lib/taihe/verify/**` (the deterministic verification dispatcher, syllogism/cipher helpers, and vendored kernels)
- `test/taihe/verify.test.mjs` (adapted verifier assertions)

The original Taihe LICENSE is the MIT License with the same copyright holder as this package. The ledger, domain/path ops, gist, and their storage modules were removed in 0.19.0; this package does not import, require, or install `@dsm93721/dsh-taihe`.

## Vendored verifier kernels

`lib/taihe/verify/vendor/` contains MIT-licensed verifier kernels from `@dsm93721/dsh-superop` 0.24.0; see `lib/taihe/verify/NOTICE.md` and `lib/taihe/verify/vendor/LICENSE-superop.txt` for the upstream notice and license. The `inference:check` operation and all compatibility adaptations are original to the Taihe/Weiyang lineage.

## Current automation modules

`lib/env-context.js`, `lib/vision.js`, `lib/immune.js`, `lib/metabolism.js`, `lib/metabolism-host.js`, `lib/net-probe.js`, and `lib/calc.js` are original to this package and its earlier Weiyang engineering work. They use DSH public APIs and add no third-party runtime dependency.

## Removed in 0.19.0

The workspace ledger, verification runner/CLI, Taihe domain records, P/NP labs, gist, and standalone network-probe tool were removed from runtime, tests, and public exports. Existing local data and DSH attachments are outside this package and are not deleted by the removal.
