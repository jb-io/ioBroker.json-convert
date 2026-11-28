# Architecture – ioBroker.json-convert

## Overview

Logic adapter without a device: JSON string in a foreign state → tree of states in the own
namespace.

## Source layout

| Path | Purpose |
|---|---|
| `src/main.ts` | adapter class: subscriptions, device creation, writing the flattened values |
| `src/json-flattener.ts` | `flattenJson(json)` → `{ "a.b.0": value }` or `null` on invalid JSON |
| `src/lib/typedef.ts` | `ObjectConfiguration`, `FlattenedObject`, `ScalarValue` |
| `src/lib/adapter-config.d.ts` | typing of `this.config` |
| `admin/jsonConfig.json` | table `objects` with the columns `objectId` and `alias` |

## Data flow

1. `onReady`: for each entry of `config.objects` the configuration is remembered by
   `objectId`, a device `<alias>` is created (`setObjectNotExists`, not awaited) and the source
   state is subscribed (`subscribeForeignStates`).
2. `onStateChange`: deleted states are only logged; updates with `ack: true` of a configured
   source are passed to `onJsonStateChanged`.
3. `JsonFlattener.flattenJson`: `JSON.parse`, then recursive `for…in` – objects and arrays
   become path segments, scalars are leaves, a top-level scalar becomes `data`. Parse errors
   return `null` (nothing is written).
4. Each leaf: `setObjectNotExistsAsync(<alias>.<key>)` with `type: mixed`, `role: indicator`,
   read-only, then `setStateAsync(..., ack: true)`. All writes run in parallel
   (`Promise.allSettled`).

## Decisions and constraints

- Update behaviour is "additive": keys missing in a new JSON are not removed.
- No `instanceObjects`, therefore no `info.connection`.
- Runtime dependency `@iobroker/adapter-core` is 2.x.
