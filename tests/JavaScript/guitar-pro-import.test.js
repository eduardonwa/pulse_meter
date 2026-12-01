import test from 'node:test'
import assert from 'node:assert/strict'
import { validateGuitarProFile, guitarProTracks, previewGuitarProTrack } from '../../resources/js/metronome/alphatab/guitar-pro-import.js'

test('accepts supported Guitar Pro extensions and rejects invalid sizes or extensions', () => {
    for (const name of ['song.gp', 'song.gp3', 'song.gp4', 'song.gp5', 'song.gpx', 'song.GP8']) {
        assert.doesNotThrow(() => validateGuitarProFile({ name, size: 100 }))
    }
    for (const file of [{ name: 'song.mid', size: 100 }, { name: 'song.gp', size: 0 }, { name: 'song.gp', size: 5000001 }]) {
        assert.throws(() => validateGuitarProFile(file))
    }
})

test('track preview retains original score and selects only the requested track for rendering', () => {
    const score = { tracks: [{ name: 'Lead' }, { name: 'Rhythm' }, {}], masterBars: [{ tempo: 100 }, { tempo: 150 }] }
    assert.deepEqual(guitarProTracks(score), [{ index: 0, name: 'Lead' }, { index: 1, name: 'Rhythm' }, { index: 2, name: 'Track 3' }])
    const calls = []
    const api = { stop: () => calls.push('stop'), renderScore: (source, tracks) => calls.push([source, tracks]) }
    previewGuitarProTrack(api, score, 1)
    assert.deepEqual(calls, ['stop', [score, [1]]])
    assert.throws(() => previewGuitarProTrack(api, score, 3))
})
