import { expect } from 'chai';
import JsonFlattener from '../src/json-flattener';

describe('JsonFlattener', () => {
    const jsonFlattener = new JsonFlattener();

    /**
     * @param value value to serialize and flatten
     * @returns the flattened object
     */
    const flatten = (value: unknown): ReturnType<JsonFlattener['flattenJson']> =>
        jsonFlattener.flattenJson(JSON.stringify(value));

    describe('scalars', () => {
        for (const value of [5, 'x', true, false, 0, '']) {
            it(`stores ${JSON.stringify(value)} as "data"`, () => {
                expect(flatten(value)).to.deep.equal({ data: value });
            });
        }
    });

    describe('objects', () => {
        it('keeps the keys of a flat object', () => {
            expect(flatten({ boolean: true, string: 'STRING', number: 5 })).to.deep.equal({
                boolean: true,
                string: 'STRING',
                number: 5,
            });
        });

        it('joins the keys of nested objects with dots', () => {
            expect(flatten({ sensor: { temperature: { value: 21.5, unit: '°C' } }, online: true })).to.deep.equal({
                'sensor.temperature.value': 21.5,
                'sensor.temperature.unit': '°C',
                online: true,
            });
        });

        it('yields nothing for empty objects', () => {
            expect(flatten({})).to.deep.equal({});
            expect(flatten({ empty: {}, value: 1 })).to.deep.equal({ value: 1 });
        });
    });

    describe('arrays', () => {
        it('uses the index as key and drops null entries', () => {
            expect(flatten({ array: [null, 1, 2, 3] })).to.deep.equal({
                'array.1': 1,
                'array.2': 2,
                'array.3': 3,
            });
        });

        it('flattens a top level array', () => {
            expect(flatten(['a', 'b'])).to.deep.equal({ 0: 'a', 1: 'b' });
        });

        it('flattens arrays of objects and nested arrays', () => {
            expect(
                flatten({
                    items: [{ name: 'first' }, { name: 'second', tags: ['x'] }],
                    matrix: [
                        [1, 2],
                        [3, 4],
                    ],
                }),
            ).to.deep.equal({
                'items.0.name': 'first',
                'items.1.name': 'second',
                'items.1.tags.0': 'x',
                'matrix.0.0': 1,
                'matrix.0.1': 2,
                'matrix.1.0': 3,
                'matrix.1.1': 4,
            });
        });
    });

    describe('null values', () => {
        it('drops null members', () => {
            expect(flatten({ a: null, b: 1 })).to.deep.equal({ b: 1 });
        });

        it('yields nothing for null', () => {
            expect(flatten(null)).to.deep.equal({});
        });
    });

    describe('invalid input', () => {
        for (const input of ['{"a":', 'not json', '', '{a: 1}', 'undefined']) {
            it(`returns null for ${JSON.stringify(input)}`, () => {
                expect(jsonFlattener.flattenJson(input)).to.equal(null);
            });
        }
    });
});
