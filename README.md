![Logo](admin/json-convert.png)
# ioBroker.json-convert

[![NPM version](https://img.shields.io/npm/v/iobroker.json-convert.svg)](https://www.npmjs.com/package/iobroker.json-convert)
[![Downloads](https://img.shields.io/npm/dm/iobroker.json-convert.svg)](https://www.npmjs.com/package/iobroker.json-convert)
![Number of Installations](https://iobroker.live/badges/json-convert-installed.svg)
![Current version in stable repository](https://iobroker.live/badges/json-convert-stable.svg)
[![License: GPL v3](https://img.shields.io/badge/License-GPLv3-blue.svg)](https://www.gnu.org/licenses/gpl-3.0)

[![NPM](https://nodei.co/npm/iobroker.json-convert.png?downloads=true)](https://nodei.co/npm/iobroker.json-convert/)

**Tests:** ![Test and Release](https://github.com/jb-io/ioBroker.json-convert/workflows/Test%20and%20Release/badge.svg)

## json-convert adapter for ioBroker

Converts a state containing a JSON string into a tree of states: every scalar value of the
JSON object gets its own state below a device of this adapter instance.

## Requirements

- One or more states whose value is a JSON string (e.g. written by MQTT, a script or another
  adapter)
- Node.js >= 22
- js-controller >= 6.0.11, admin >= 7.6.20

## Configuration

### Objects

A table with one row per JSON source:

| Column | Description |
|---|---|
| Object ID | ID of the state that contains the JSON string, e.g. `0_userdata.0.weather` |
| Alias | Name of the device below `json-convert.<instance>` that receives the converted states, e.g. `weather` |

## States

For each configured row a device `json-convert.<instance>.<alias>` is created. On every
update of the source state the JSON is flattened and written to states below it:

```json
{ "temperature": 21.5, "wind": { "speed": 12 }, "days": ["mon", "tue"] }
```

| State | Value |
|---|---|
| `<alias>.temperature` | `21.5` |
| `<alias>.wind.speed` | `12` |
| `<alias>.days.0` | `"mon"` |
| `<alias>.days.1` | `"tue"` |

A JSON value that is not an object (e.g. `42`) is written to `<alias>.data`. All states are
read-only (`type: mixed`) and written with `ack: true`. The adapter has no `info.connection`.

## Behaviour worth knowing

- Only updates of the source state with `ack: true` are converted.
- Invalid JSON is ignored silently, the existing states keep their values.
- Keys that are missing in a later update are neither deleted nor reset – their states keep
  the last value.
- `null` values and empty objects/arrays create no state.

## Changelog
<!--
    Placeholder for the next version (at the beginning of the line):
    ### **WORK IN PROGRESS**
-->

### **WORK IN PROGRESS**
* [TASK] Harmonize project structure, tooling and tests
* [TASK] Require @iobroker/adapter-core ^2.6.8 (previously merged on GitHub by Dependabot)
* [TASK] Require js-controller >= 6.0.11 and admin >= 7.6.20
* [TASK] Test on Node.js 22.x, 24.x and 26.x, publish to npm via trusted publishing and update the Dependabot configuration

### 0.1.0 (2023-03-29)
* [TASK] Code refactoring
* [TASK] Add test cases

### 0.0.3 (2023-03-07)
* [BUGFIX] Handle json decode exception 
* [TASK] Fix adapter checks

### 0.0.2 (2023-03-05)
* [FEATURE] Basic implementation

### 0.0.1 (2023-03-05)
* [TASK] initial release

## License

[Licensed under GPLv3](LICENSE) Copyright (c) 2023-2026 jb-io
