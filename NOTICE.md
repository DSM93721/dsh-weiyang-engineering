# Third-party and inherited-code notice

`@dsm93721/dsh-weiyang` is MIT-licensed; see [LICENSE](LICENSE).

## Inherited from Taihe 0.9.0

Portions of this package are adapted from `@dsm93721/dsh-taihe` version 0.9.0, also Copyright (c) 2026 DSM93721 under the MIT License:

- `lib/taihe/engine.js`, `store.js`, `schema.js` (as `schemas.js`), `core.js`, `inference.js`, `gist.js`, and `lib/taihe/verify/**`
- `test/taihe/**` (test harness and assertions adapted to the engineering tool set)

The original Taihe LICENSE is the MIT License with the same copyright holder as this package. The original `.dsh/taihe/sessions` ledger path and `TAIHE_*` compatibility error codes are retained only for old-record compatibility; this package does not import, require, or install `@dsm93721/dsh-taihe`.

## Vendored verifier kernels

`lib/taihe/verify/vendor/` contains MIT-licensed verifier kernels from `@dsm93721/dsh-superop` 0.24.0; see `lib/taihe/verify/NOTICE.md` and `lib/taihe/verify/vendor/LICENSE-superop.txt` for the upstream notice and license. The `inference:check` operation and all compatibility adaptations are original to the Taihe/Weiyang lineage.
