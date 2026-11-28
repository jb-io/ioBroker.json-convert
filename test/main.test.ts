import { expect } from 'chai';
import { createMockEnvironment, loadAdapter, logged, object, runReady, runUnload, stateValue, type MockEnvironment } from './helpers/mockAdapter';

const SOURCE = 'mqtt.0.tele.sensor.SENSOR';
const OTHER = 'mqtt.0.tele.plug.STATE';

/**
 * @returns a started adapter converting two source states
 */
async function started(): Promise<MockEnvironment> {
    const env = createMockEnvironment('json-convert', {
        objects: [
            { objectId: SOURCE, alias: 'sensor' },
            { objectId: OTHER, alias: 'plug' },
        ],
    });
    loadAdapter(env);
    await runReady(env.adapter);
    return env;
}

/**
 * Sends a state change to the adapter as js-controller would.
 *
 * @param env environment
 * @param id foreign state id
 * @param val new value
 * @param ack acknowledged flag
 */
async function changeState(env: MockEnvironment, id: string, val: ioBroker.StateValue, ack = true): Promise<void> {
    await env.adapter.stateChangeHandler(id, { val, ack, ts: Date.now(), lc: Date.now(), from: 'system.adapter.mqtt.0' });
}

/**
 * @param env environment
 * @returns the ids of all states the adapter created
 */
const createdStates = (env: MockEnvironment): string[] => Object.keys(env.database.getObjects('json-convert.0.*', 'state'));

describe('main (wiring)', () => {
    describe('start', () => {
        it('creates a device per configured alias and subscribes its source state', async () => {
            const env = await started();

            expect(object(env, 'sensor')).to.deep.include({ type: 'device' });
            expect(object(env, 'sensor').common).to.deep.equal({ name: 'sensor', icon: '/icons/device-icon.svg' });
            expect(object(env, 'plug').type).to.equal('device');
            expect(env.adapter.subscribeForeignStates.getCalls().map((call: { args: string[] }) => call.args[0])).to.deep.equal([
                SOURCE,
                OTHER,
            ]);
        });

        it('starts without configured objects', async () => {
            const env = createMockEnvironment('json-convert', { objects: [] });
            loadAdapter(env);

            await runReady(env.adapter);

            expect(env.adapter.subscribeForeignStates.called).to.equal(false);
        });
    });

    describe('conversion', () => {
        it('writes every value of the JSON as acknowledged state below the alias', async () => {
            const env = await started();

            await changeState(env, SOURCE, JSON.stringify({ Time: '2026-11-28T10:00:00', AM2301: { Temperature: 21.5, Humidity: 48 } }));

            expect(stateValue(env, 'sensor.Time')).to.equal('2026-11-28T10:00:00');
            expect(stateValue(env, 'sensor.AM2301.Temperature')).to.equal(21.5);
            expect(stateValue(env, 'sensor.AM2301.Humidity')).to.equal(48);
            expect(env.database.getState('json-convert.0.sensor.AM2301.Temperature').ack).to.equal(true);
        });

        it('creates read-only mixed states named after their id', async () => {
            const env = await started();

            await changeState(env, SOURCE, JSON.stringify({ value: 1 }));

            expect(object(env, 'sensor.value').common).to.deep.equal({
                name: 'sensor.value',
                type: 'mixed',
                role: 'indicator',
                read: true,
                write: false,
            });
        });

        it('keeps the objects and updates the values on the next change', async () => {
            const env = await started();

            await changeState(env, SOURCE, JSON.stringify({ value: 1 }));
            await changeState(env, SOURCE, JSON.stringify({ value: 2 }));

            expect(stateValue(env, 'sensor.value')).to.equal(2);
        });

        it('writes a scalar payload to "data"', async () => {
            const env = await started();

            await changeState(env, OTHER, 'true');

            expect(stateValue(env, 'plug.data')).to.equal(true);
        });

        it('keeps the sources apart', async () => {
            const env = await started();

            await changeState(env, OTHER, JSON.stringify({ POWER: 'ON' }));

            expect(createdStates(env)).to.deep.equal(['json-convert.0.plug.POWER']);
        });
    });

    describe('ignored changes', () => {
        it('ignores commands (ack = false)', async () => {
            const env = await started();

            await changeState(env, SOURCE, JSON.stringify({ value: 1 }), false);

            expect(createdStates(env)).to.be.empty;
        });

        it('ignores states that are not configured', async () => {
            const env = await started();

            await changeState(env, 'mqtt.0.other', JSON.stringify({ value: 1 }));

            expect(createdStates(env)).to.be.empty;
        });

        it('does not crash on invalid JSON', async () => {
            const env = await started();

            await changeState(env, SOURCE, '{"value":');

            expect(createdStates(env)).to.be.empty;
        });

        it('logs a deleted source state', async () => {
            const env = await started();

            await env.adapter.stateChangeHandler(SOURCE, null);

            expect(logged(env, 'info')).to.deep.equal([`state ${SOURCE} deleted`]);
        });
    });

    it('calls the unload callback', async () => {
        const env = await started();

        await runUnload(env.adapter);
    });
});
