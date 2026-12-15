import assert from 'node:assert/strict';
import test from 'node:test';
import { mapLicense } from '../server/src/domain/pexipMapping.ts';

test('mapLicense handles wrapped objects, direct objects, alternate Pexip keys, and multi-row aggregation', () => {
    assert.deepEqual(
        mapLicense({
            objects: [{ port_total: 120, port_count: 14, audio_total: 40, audio_count: 3 }],
        }),
        { portsTotal: 120, portsUsed: 14, audioTotal: 40, audioUsed: 3 }
    );

    assert.deepEqual(
        mapLicense({
            total_ports: 60,
            used_ports: 9,
            audio_ports_total: 20,
            audio_ports_used: 2,
        }),
        { portsTotal: 60, portsUsed: 9, audioTotal: 20, audioUsed: 2 }
    );

    assert.deepEqual(
        mapLicense([
            { port_total: 50, port_count: 10 },
            { port_total: 25, port_count: 5 },
        ]),
        { portsTotal: 75, portsUsed: 15, audioTotal: 0, audioUsed: 0 }
    );

    assert.deepEqual(mapLicense(null), {
        portsTotal: 0,
        portsUsed: 0,
        audioTotal: 0,
        audioUsed: 0,
    });
});
