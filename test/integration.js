const fs = require('fs');
const os = require('os');
const path = require('path');
const { expect } = require('chai');
const { tests } = require('@iobroker/testing');

// The harness installs the adapter into a temp dir where neither .npmrc nor the lock
// file apply; pin legacy-peer-deps for local runs (see ../CI-TROUBLESHOOTING.md §6).
process.env.NPM_CONFIG_LEGACY_PEER_DEPS = 'false';

/** Adapter name taken from io-package.json instead of being hard-coded. */
const ADAPTER_NAME = require('../io-package.json').common.name;

/** Source state the test run provides itself; the adapter subscribes to it via native.objects. */
const SOURCE_ID = '0_userdata.0.json_source';

/** Alias (device name) the derived states are created under. */
const ALIAS = 'device1';

/** Configuration with one source state mapped to ALIAS. */
const CONFIG_WITH_SOURCE = {
    objects: [{ objectId: SOURCE_ID, alias: ALIAS }],
};

/** Upper bound for polling until the adapter has written the derived states. */
const WAIT_MS = 10000;

/**
 * it() with an explicit timeout above WAIT_MS; mocha's default of 2 s would otherwise abort
 * before the polling reaches the meaningful comparison.
 *
 * @param {string} title test name
 * @param {() => Promise<void>} fn test body
 */
const check = (title, fn) => it(title, fn).timeout(WAIT_MS + 5000);

/**
 * Full ID of a state owned by the adapter.
 *
 * @param {string} id relative ID such as "device1.temperature"
 */
const fullId = id => `${ADAPTER_NAME}.0.${id}`;

/**
 * @param {number} ms wait time
 */
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * Waits until the condition is met and returns the last result.
 *
 * @template T
 * @param {() => Promise<T>} read returns the current state
 * @param {(current: T) => boolean} isMet checks the state
 * @param {number} timeoutMs upper bound
 * @returns {Promise<T>} the state read last
 */
async function waitUntil(read, isMet, timeoutMs = WAIT_MS) {
    const end = Date.now() + timeoutMs;
    let current = await read();
    while (!isMet(current) && Date.now() < end) {
        await sleep(250);
        current = await read();
    }
    return current;
}

/**
 * Waits until all derived states carry the expected values, then compares.
 *
 * @param {import('@iobroker/testing/build/tests/integration/lib/harness').TestHarness} harness harness instance from getHarness()
 * @param {Record<string, unknown>} expected relative state ID -> expected value
 */
async function expectValues(harness, expected) {
    const read = async () => {
        const actual = {};
        for (const id of Object.keys(expected)) {
            actual[id] = (await harness.states.getStateAsync(fullId(id)))?.val ?? null;
        }
        return actual;
    };
    const actual = await waitUntil(read, current => Object.keys(expected).every(id => current[id] === expected[id]));
    expect(actual).to.deep.equal(expected);
}

/**
 * Writes JSON into the source state. ack: true by default, because the adapter only reacts
 * to confirmed values (e.g. written by another adapter).
 *
 * @param {import('@iobroker/testing/build/tests/integration/lib/harness').TestHarness} harness harness instance from getHarness()
 * @param {string} val raw (possibly invalid) JSON string
 * @param {boolean} ack ack flag of the written state
 */
async function setSource(harness, val, ack = true) {
    await harness.states.setStateAsync(SOURCE_ID, { val, ack });
}

/**
 * Deletes the source state and all of the adapter's own states and objects.
 *
 * The states DB demonstrably survives the per-suite database reset (see
 * excess-energy-control); without this cleanup a stale derived value could satisfy a
 * comparison before the adapter has processed anything.
 *
 * @param {import('@iobroker/testing/build/tests/integration/lib/harness').TestHarness} harness harness instance from getHarness()
 */
async function clearStates(harness) {
    for (const pattern of ['0_userdata.0.*', `${ADAPTER_NAME}.0.*`]) {
        for (const id of (await harness.states.getKeys(pattern)) ?? []) {
            await harness.states.delState(id);
        }
    }
    for (const id of await ownObjectIds(harness)) {
        await harness.objects.delObjectAsync(id);
    }
}

/**
 * IDs of all objects below the adapter instance namespace.
 *
 * @param {import('@iobroker/testing/build/tests/integration/lib/harness').TestHarness} harness harness instance from getHarness()
 * @returns {Promise<string[]>} object IDs
 */
async function ownObjectIds(harness) {
    const objects = await harness.objects.getObjectListAsync({
        startkey: `${ADAPTER_NAME}.0.`,
        endkey: `${ADAPTER_NAME}.0.香`,
    });
    return (objects?.rows ?? []).map(row => row.id);
}

/**
 * Registers a before hook that cleans up, creates the source object, sets the configuration
 * and starts the adapter. Must be called inside suite().
 *
 * @param {() => import('@iobroker/testing/build/tests/integration/lib/harness').TestHarness} getHarness from suite()
 * @param {object} config native configuration of the instance
 * @returns {() => import('@iobroker/testing/build/tests/integration/lib/harness').TestHarness} accessor for the harness
 */
function startAdapter(getHarness, config) {
    let harness;
    before(async function () {
        this.timeout(60000);
        harness = getHarness();
        await clearStates(harness);
        await harness.objects.setObjectAsync(SOURCE_ID, {
            type: 'state',
            common: { name: 'JSON source', type: 'string', role: 'json', read: true, write: true },
            native: {},
        });
        await harness.changeAdapterConfig(ADAPTER_NAME, { native: config });
        await harness.startAdapterAndWait();
    });
    return () => harness;
}

/**
 * Asserts that the adapter process is still running (not exited, no crash).
 *
 * @param {import('@iobroker/testing/build/tests/integration/lib/harness').TestHarness} harness harness instance from getHarness()
 */
function expectRunning(harness) {
    expect(harness.isAdapterRunning(), 'adapter process started').to.equal(true);
    expect(harness.didAdapterStop(), 'adapter process exited').to.equal(false);
}

/**
 * Log file the js-controller logger of the test installation writes to. The harness inherits
 * stdio, so the file is the only place the adapter's log lines can be read back from.
 *
 * @param {import('@iobroker/testing/build/tests/integration/lib/harness').TestHarness} harness harness instance from getHarness()
 * @returns {string} path of the current log file
 */
function logFile(harness) {
    // testDir is private in the typings but a plain property at runtime.
    const testDir = harness.testDir ?? path.join(os.tmpdir(), `test-iobroker.${ADAPTER_NAME}`);
    return path.join(testDir, 'log', 'iobroker.current.log');
}

/**
 * Current size of the log file; used as offset to only look at lines written afterwards.
 *
 * @param {string} file log file
 * @returns {number} size in bytes, 0 if the file does not exist yet
 */
function logSize(file) {
    try {
        return fs.statSync(file).size;
    } catch {
        return 0;
    }
}

/**
 * Log content written after the given offset.
 *
 * @param {string} file log file
 * @param {number} offset byte offset from logSize()
 * @returns {string} new log content
 */
function logSince(file, offset) {
    try {
        return fs.readFileSync(file).subarray(offset).toString('utf8');
    } catch {
        return '';
    }
}

tests.integration(path.join(__dirname, '..'), {
    // Every suite() starts its own adapter instance; the it() blocks within one suite()
    // share it and build on each other.
    defineAdditionalTests({ suite }) {
        suite('1. Start without configuration', getHarness => {
            const harness = startAdapter(getHarness, { objects: [] });

            check('starts and stays alive', async () => {
                const alive = await waitUntil(
                    async () => (await harness().states.getStateAsync(`system.adapter.${ADAPTER_NAME}.0.alive`))?.val,
                    val => val === true,
                );
                expect(alive).to.equal(true);
                expectRunning(harness());
            });

            check('defines no info.connection (logic adapter without a connection)', async () => {
                // io-package.json has no instanceObjects and connectionType "local": there is no
                // device to be connected to, so no connection state is reported at all.
                expect(await harness().objects.getObjectAsync(fullId('info.connection'))).to.not.be.ok;
                expect(await harness().states.getStateAsync(fullId('info.connection'))).to.not.be.ok;
            });

            check('creates no objects of its own', async () => {
                expect(await ownObjectIds(harness())).to.deep.equal([]);
            });
        });

        suite('2. Source state with JSON', getHarness => {
            const harness = startAdapter(getHarness, CONFIG_WITH_SOURCE);

            check('creates the device object for the alias', async () => {
                const device = await waitUntil(
                    () => harness().objects.getObjectAsync(fullId(ALIAS)),
                    obj => !!obj,
                );
                expect(device).to.be.an('object');
                expect(device.type).to.equal('device');
                expect(device.common.name).to.equal(ALIAS);
            });

            check('flattens nested objects and arrays into states', async () => {
                await setSource(
                    harness(),
                    JSON.stringify({
                        temperature: 21.5,
                        on: true,
                        name: 'living room',
                        nested: { level: 1, deeper: { text: 'deep' } },
                        list: [10, 20],
                    }),
                );
                await expectValues(harness(), {
                    [`${ALIAS}.temperature`]: 21.5,
                    [`${ALIAS}.on`]: true,
                    [`${ALIAS}.name`]: 'living room',
                    [`${ALIAS}.nested.level`]: 1,
                    [`${ALIAS}.nested.deeper.text`]: 'deep',
                    [`${ALIAS}.list.0`]: 10,
                    [`${ALIAS}.list.1`]: 20,
                });
                const state = await harness().states.getStateAsync(fullId(`${ALIAS}.temperature`));
                expect(state?.ack).to.equal(true);
                const object = await harness().objects.getObjectAsync(fullId(`${ALIAS}.nested.deeper.text`));
                expect(object?.type).to.equal('state');
                expect(object?.common).to.include({ type: 'mixed', read: true, write: false });
            });

            check('updates the derived states on a new value', async () => {
                await setSource(harness(), JSON.stringify({ temperature: 19, on: false, nested: { level: 2 } }));
                await expectValues(harness(), {
                    [`${ALIAS}.temperature`]: 19,
                    [`${ALIAS}.on`]: false,
                    [`${ALIAS}.nested.level`]: 2,
                    // Keys missing in the new JSON keep their last value.
                    [`${ALIAS}.name`]: 'living room',
                });
            });

            check('maps a scalar JSON value to "<alias>.data"', async () => {
                await setSource(harness(), '42');
                await expectValues(harness(), { [`${ALIAS}.data`]: 42 });
            });

            check('ignores values written without ack', async () => {
                await setSource(harness(), JSON.stringify({ temperature: 99 }), false);
                // Follow up with a confirmed value: once that one is processed, the unconfirmed
                // one before it has been seen (and ignored) as well.
                await setSource(harness(), JSON.stringify({ marker: 'ack' }));
                await expectValues(harness(), {
                    [`${ALIAS}.marker`]: 'ack',
                    [`${ALIAS}.temperature`]: 19,
                });
            });
        });

        suite('3. Invalid JSON', getHarness => {
            const harness = startAdapter(getHarness, CONFIG_WITH_SOURCE);

            check('does not crash and keeps the derived states', async () => {
                await setSource(harness(), JSON.stringify({ temperature: 20 }));
                await expectValues(harness(), { [`${ALIAS}.temperature`]: 20 });

                await setSource(harness(), '{"temperature": 30, "broken": ');
                await setSource(harness(), 'no json at all');
                // A valid value afterwards proves the adapter survived and processed the invalid ones.
                await setSource(harness(), JSON.stringify({ marker: 'after-invalid' }));
                await expectValues(harness(), {
                    [`${ALIAS}.marker`]: 'after-invalid',
                    [`${ALIAS}.temperature`]: 20,
                });
                expect(await harness().objects.getObjectAsync(fullId(`${ALIAS}.broken`))).to.not.be.ok;
                expectRunning(harness());
                const alive = await harness().states.getStateAsync(`system.adapter.${ADAPTER_NAME}.0.alive`);
                expect(alive?.val).to.equal(true);
            });

            // Pending: known bug - JsonFlattener.flattenJson() swallows the JSON.parse error and
            // returns null, onJsonStateChanged() then drops the value silently without any log
            // output (plan-06 "Befunde im Adapter-Code"). Target behaviour: a warning that names
            // the source state.
            it.skip('logs a warning naming the source state', async () => {
                const file = logFile(harness());
                const offset = logSize(file);
                await setSource(harness(), '{"broken": ');
                await setSource(harness(), JSON.stringify({ marker: 'after-warning' }));
                await expectValues(harness(), { [`${ALIAS}.marker`]: 'after-warning' });
                const lines = logSince(file, offset)
                    .split('\n')
                    .filter(line => /warn/.test(line) && line.includes(`${ADAPTER_NAME}.0`));
                expect(
                    lines.some(line => line.includes(SOURCE_ID)),
                    lines.join('\n'),
                ).to.equal(true);
            }).timeout(WAIT_MS + 5000);
        });
    },
});
