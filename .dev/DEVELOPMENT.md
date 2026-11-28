# Development notes – ioBroker.json-convert

Commands, tests, dev-server and release: see `../AGENTS.md`. The README chapter
"Developer manual" of `@iobroker/create-adapter` was removed; its still useful links:

- [ioBroker development and coding best practices](https://github.com/ioBroker/ioBroker.repositories#development-and-coding-best-practices)
- [Compile settings of `@iobroker/adapter-dev`](https://github.com/ioBroker/adapter-dev#compile-adapter-files) and [managing translations](https://github.com/ioBroker/adapter-dev#manage-translations)
- [release-script command line](https://github.com/AlCalzone/release-script#command-line)
- [Requirements for adapters in the ioBroker repositories](https://github.com/ioBroker/ioBroker.repositories#requirements-for-adapter-to-get-added-to-the-latest-repository)
- [`dev-server` command line](https://github.com/ioBroker/dev-server#command-line)
- Disclaimer from the template: consider copyrights and trademarks when using names or logos
  of a company.

## Open tasks

From the former README section "Open Tasks":

- Insert translations
- ~~Create README~~ (done in the harmonization round 2026-11)
- Add configuration whether `ack` is required for an update
- Add configuration to select the update behaviour "replacing" or "additive"

## Known issues

Found while writing the tests (2026-11). `src/` was not changed in that round; the affected
tests are marked `it.skip` with a reference to the bug.

- Invalid JSON is dropped silently (the error is swallowed in `flattenJson()`), no warning in
  the log.
- `setObjectNotExists` for the device is not awaited.
- `this.config.objects` is used without a guard.
- `ack: false` updates are ignored silently; missing keys keep their old values (now
  documented in the README).
- Runtime dependency `@iobroker/adapter-core` 2.x, `common.dependencies js-controller >=3.3.22`.
- Lint warnings in existing code (rules set to `warn` in `eslint.config.mjs`).
- Formatting with Prettier (`npm run format`) as a separate commit.
