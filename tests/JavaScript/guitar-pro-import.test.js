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


import { parseGuitarProMeasures, guitarProSequence, buildGuitarProSelection } from '../../resources/js/metronome/alphatab/guitar-pro-selection.js'

test('measure syntax preserves order, repetitions and ranges; blank means entire track', () => {
    assert.equal(parseGuitarProMeasures(' ', 50), null)
    assert.deepEqual(parseGuitarProMeasures('4-6, 10, 2, 2', 50), [4, 5, 6, 10, 2, 2])
    for (const value of ['0', '51', '8-4', '4,,5', '4.5', '4-']) {
        assert.throws(() => parseGuitarProMeasures(value, 50))
    }
})

test('optional rest occurs only at a discontinuity', () => {
    const measures = [4, 5, 10, 11, 3]
    assert.deepEqual(guitarProSequence(measures, true).map(x => x.rest ? null : x.source), [4, 5, null, 10, 11, null, 3])
    assert.deepEqual(guitarProSequence(measures, false).map(x => x.source), measures)
})

test('selection preserves source data and copies meter and tempo into gap measures', () => {
    const score = { tempo: 100, masterBars: [
        { timeSignatureNumerator: 4, tempoAutomations: [] },
        { timeSignatureNumerator: 7, timeSignatureDenominator: 8, tempoAutomations: [{ type: 0, value: 150, ratioPosition: 0 }] },
        { timeSignatureNumerator: 3, tempoAutomations: [] },
    ], tracks: [{ staves: [{ bars: [1, 2, 3].map(fret => ({ voices: [{ beats: [{ duration: 4, notes: [{ fret }] }] }] })) }] }] }
    const before = JSON.stringify(score)
    const alphaTab = { model: { JsonConverter: { scoreToJson: JSON.stringify, jsonToScore: json => JSON.parse(json) } } }
    const selected = buildGuitarProSelection(alphaTab, score, 0, [2, 1], true)
    assert.equal(JSON.stringify(score), before)
    assert.equal(selected.masterBars.length, 3)
    assert.equal(selected.masterBars[1].timeSignatureNumerator, 7)
    assert.equal(selected.masterBars[1].tempoAutomations[0].value, 150)
    assert.equal(selected.masterBars[2].tempoAutomations[0].value, 100)
    assert.deepEqual(selected.tracks[0].staves[0].bars[1].voices[0].beats[0].notes, [])
})

import { normalizeGuitarProFragment, guitarProFragmentMeasures } from '../../resources/js/metronome/alphatab/guitar-pro-selection.js'

test('fragment preserves boundary rhythms, source and included ties', () => {
    const beat = (index, fret, duration, extra = {}) => ({ index, duration, notes: [{ fret, ...extra }] })
    const score = { tempo: 100, masterBars: [{}, {}], tracks: [{ staves: [{ bars: [
        { voices: [{ beats: [beat(0, 12, 4), beat(1, 17, 8)] }] },
        { voices: [{ beats: [beat(0, 17, 8, { isTieDestination: true }), beat(1, 19, 4)] }] },
    ] }] }] }
    // Model links are normally cyclic; use a minimal origin fixture.
    const bars = score.tracks[0].staves[0].bars
    bars[1].voices[0].beats[0].notes[0].tieOrigin = { beat: { index: 1, voice: { bar: { index: 0 } } } }
    const before = JSON.stringify(score)
    const converter = { scoreToJson: JSON.stringify, jsonToScore: JSON.parse }
    const alphaTab = { model: { JsonConverter: converter } }
    const fragment = normalizeGuitarProFragment({ measure: 2, beat: 0 }, { measure: 1, beat: 1 })
    const selected = buildGuitarProSelection(alphaTab, score, 0, guitarProFragmentMeasures(fragment), false, undefined, fragment)
    const result = selected.tracks[0].staves[0].bars
    assert.deepEqual(result[0].voices[0].beats[0].notes, [])
    assert.equal(result[0].voices[0].beats[0].duration, 4)
    assert.equal(result[0].voices[0].beats[1].notes[0].fret, 17)
    assert.equal(result[1].voices[0].beats[0].notes[0].isTieDestination, true)
    assert.deepEqual(result[1].voices[0].beats[1].notes, [])
    assert.equal(JSON.stringify(score), before)
    const orphan = normalizeGuitarProFragment({ measure: 2, beat: 0 }, { measure: 2, beat: 1 })
    assert.throws(() => buildGuitarProSelection(alphaTab, score, 0, [2], false, undefined, orphan), /original attack/)
})
