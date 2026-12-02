import test from 'node:test'
import assert from 'node:assert/strict'
import { parseGuitarProMeasures, guitarProSequence, buildGuitarProSelection, fragmentFromHighlight, fragmentMeasures, fragmentFromPlaybackRange } from '../../resources/js/metronome/alphatab/guitar-pro-selection.js'
import { validateGuitarProFile, guitarProTracks, previewGuitarProTrack, resolveGuitarProFragment, guitarProPreviewMethods } from '../../resources/js/metronome/alphatab/guitar-pro-import.js'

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


test('native range endpoints normalize reverse drags and reject foreign beats', () => {
    const bars = [0, 1].map(index => {
        const bar = { index, voices: [] }
        const voice = { bar, beats: [] }
        voice.beats = [0, 1].map(index => ({ index, voice }))
        bar.voices.push(voice)
        return bar
    })
    const track = { staves: [{ bars }] }
    const a = bars[0].voices[0].beats[1], b = bars[1].voices[0].beats[0]
    const expected = { start: { measure: 1, beat: 1 }, end: { measure: 2, beat: 0 } }
    assert.deepEqual(fragmentFromHighlight(track, { startBeat: b, endBeat: a }), expected)
    assert.deepEqual(fragmentMeasures(expected), [1, 2])
    assert.equal(fragmentFromHighlight(track, {}), null)
    assert.equal(fragmentFromHighlight(track, { startBeat: {...a}, endBeat: b }), null)
})

test('fragment retains the attack and continuation, masking only excluded rhythmic positions', () => {
    const score = { tempo: 100, masterBars: [{}, {}], tracks: [{ staves: [{ bars: [
        { voices: [{ beats: [{ duration: 4, dots: 1, notes: [{ fret: 12 }] }, { duration: 8, notes: [{ fret: 17 }] }] }] },
        { voices: [{ beats: [{ duration: 8, notes: [{ fret: 17, isTieDestination: true, tieOrigin: { beat: { index: 1, voice: { bar: { index: 0 } } } } }] }, { duration: 4, notes: [{ fret: 19 }] }] }] },
    ] }] }] }
    const before = JSON.stringify(score)
    const alphaTab = { model: { JsonConverter: { scoreToJson: JSON.stringify, jsonToScore: JSON.parse } } }
    const range = { start: { measure: 1, beat: 1 }, end: { measure: 2, beat: 0 } }
    const selected = buildGuitarProSelection(alphaTab, score, 0, [1, 2], false, undefined, range)
    const bars = selected.tracks[0].staves[0].bars
    assert.deepEqual(bars[0].voices[0].beats[0], { duration: 4, dots: 1, notes: [], isEmpty: false })
    assert.equal(bars[0].voices[0].beats[1].notes[0].fret, 17)
    assert.equal(bars[1].voices[0].beats[0].notes[0].isTieDestination, true)
    assert.deepEqual(bars[1].voices[0].beats[1].notes, [])
    assert.equal(JSON.stringify(score), before)
    assert.throws(() => buildGuitarProSelection(alphaTab, score, 0, [2], false, undefined, {
        start: { measure: 2, beat: 0 }, end: { measure: 2, beat: 1 },
    }), /original attack in measure 1/)
    assert.throws(() => buildGuitarProSelection(alphaTab, score, 0, [2], false), /original attack in measure 1/)
})

test('native playback range resolves inclusive beats using exclusive end tick', () => {
    const bars = [0, 1].map(index => {
        const bar = { index, voices: [] }
        const voice = { bar, beats: [] }
        voice.beats = [0, 1].map(index => ({ index, voice, id: 2 * bar.index + index }))
        bar.voices.push(voice)
        return bar
    })
    const track = { staves: [{ bars }] }
    const calls = []
    const api = {
        playbackRange: { startTick: 480, endTick: 1440 },
        tickCache: { findBeat(tracks, tick) {
            calls.push([Array.from(tracks), tick])
            return { currentBeat: tick < 960 ? bars[0].voices[0].beats[1] : bars[1].voices[0].beats[0] }
        } },
    }
    assert.deepEqual(fragmentFromPlaybackRange(api, track, 2), {
        start: { measure: 1, beat: 1 }, end: { measure: 2, beat: 0 },
    })
    assert.deepEqual(calls, [[[2], 480], [[2], 1439]])
    api.playbackRange = null
    assert.equal(fragmentFromPlaybackRange(api, track, 2), null)
})

test('preview and direct import share native fragment resolution', () => {
    const bar = { index: 0, voices: [] }
    const voice = { bar, beats: [] }
    voice.beats = [0, 1, 2].map(index => ({ index, voice }))
    bar.voices.push(voice)
    const track = { staves: [{ bars: [bar] }] }
    const range = { start: { measure: 1, beat: 1 }, end: { measure: 1, beat: 2 } }
    const api = { playbackRange: { startTick: 480, endTick: 1440 }, tickCache: {
        findBeat: (_tracks, tick) => ({ currentBeat: voice.beats[tick < 960 ? 1 : 2] }),
    } }
    assert.deepEqual(resolveGuitarProFragment(api, track, 0, {
        startBeat: voice.beats[1], endBeat: voice.beats[2],
    }), range)
    assert.deepEqual(resolveGuitarProFragment(api, track, 0, null), range)
    assert.equal(resolveGuitarProFragment({ playbackRange: null }, track, 0, null), null)
    assert.throws(() => resolveGuitarProFragment({ playbackRange: api.playbackRange }, track, 0, null), /active fragment/)
})

test('closing a Guitar Pro preview clears the fragment-preview state', () => {
    const editor = guitarProPreviewMethods()
    editor.guitarProFragmentPreview = true
    editor.guitarProHasHighlight = true
    editor.dismissGuitarProPreview()
    assert.equal(editor.guitarProFragmentPreview, false)
    assert.equal(editor.guitarProHasHighlight, false)
})

test('selected grace notes retain their original notation and excluded ornaments add no rests', () => {
    const beats = [
        { duration: 16, graceType: 2, notes: [{ fret: 7, isHammerPullOrigin: true }] },
        { duration: 4, graceType: 0, notes: [{ fret: 8, isHammerPullDestination: true }] },
        { duration: 4, notes: [{ fret: 10 }] },
        { duration: 16, graceType: 2, notes: [{ fret: 10 }] },
        { duration: 4, notes: [{ fret: 12 }] },
    ]
    const score = { tempo: 100, masterBars: [{}], tracks: [{ staves: [{ bars: [
        { voices: [{ beats }, { beats: [{ isEmpty: true, notes: [] }] }] },
    ] }] }] }
    const alphaTab = { model: { JsonConverter: { scoreToJson: JSON.stringify, jsonToScore: JSON.parse } } }
    const before = JSON.stringify(score)
    const range = { start: { measure: 1, beat: 0 }, end: { measure: 1, beat: 2 } }
    const selected = buildGuitarProSelection(alphaTab, score, 0, [1], false, undefined, range)
    const result = selected.tracks[0].staves[0].bars[0].voices
    assert.equal(result[0].beats[0].graceType, 2)
    assert.equal(result[0].beats[0].notes[0].isHammerPullOrigin, true)
    assert.equal(result[0].beats[1].notes[0].isHammerPullDestination, true)
    assert.equal(result[0].beats.length, 4)
    assert.deepEqual(result[0].beats[3], { duration: 4, notes: [], isEmpty: false })
    assert.deepEqual(result[1].beats, [{ isEmpty: true, notes: [] }])
    assert.equal(JSON.stringify(score), before)
    assert.throws(() => buildGuitarProSelection(alphaTab, score, 0, [1], false, undefined, {
        start: { measure: 1, beat: 0 }, end: { measure: 1, beat: 0 },
    }), /include the following main note/)
})
