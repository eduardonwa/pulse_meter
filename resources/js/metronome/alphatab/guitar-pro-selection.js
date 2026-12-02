export function parseGuitarProMeasures(value, count) {
    if (!Number.isSafeInteger(count) || count < 1) throw new Error('No measures found.')
    if (!value.trim()) return null
    const result = []
    for (const token of value.split(',')) {
        const match = token.trim().match(/^(\d+)(?:\s*-\s*(\d+))?$/)
        if (!match) throw new Error('Use measure numbers or ranges, e.g. 4-10, 15, 2.')
        const start = Number(match[1]), end = Number(match[2] ?? match[1])
        if (start < 1 || end > count || end < start) throw new Error('Measures must be between 1 and ' + count + '.')
        if (result.length + end - start + 1 > 1000) throw new Error('Select at most 1000 measures.')
        for (let n = start; n <= end; n++) result.push(n)
    }
    return result
}

export function guitarProSequence(measures, insertRests) {
    return measures.flatMap((number, index) =>
        insertRests && index > 0 && number !== measures[index - 1] + 1
            ? [{ rest: true, source: measures[index - 1] }, { rest: false, source: number }]
            : [{ rest: false, source: number }])
}

// Work on the serialized graph, never on the source score. Use the preceding
// measure's meter for a separator and its ending tempo for the count-through.
export function buildGuitarProSelection(alphaTab, score, trackIndex, measures, insertRests, settings, fragment = null) {
    const converter = alphaTab.model.JsonConverter
    const original = JSON.parse(converter.scoreToJson(score))
    const key = (object, name) => Object.keys(object).find(k => k.toLowerCase() === name.toLowerCase()) ?? name
    const get = (object, name) => object?.[key(object ?? {}, name)]
    const set = (object, name, value) => { object[key(object, name)] = value }
    const clone = object => JSON.parse(JSON.stringify(object))
    const masterBars = get(original, 'masterBars')
    const tracks = get(original, 'tracks')
    const track = tracks?.[trackIndex]
    if (!track || !masterBars?.length) throw new Error('Invalid Guitar Pro score.')
    const sequence = guitarProSequence(measures, insertRests)
    if (fragment) validateFragment(score.tracks[trackIndex], fragment)
    const tempos = []
    let tempo = get(original, 'tempo') || 120
    for (const bar of masterBars) {
        const automations = get(bar, 'tempoAutomations') ?? []
        const start = automations.find(a => Number(get(a, 'ratioPosition') ?? 0) === 0)
        tempos.push(start ? get(start, 'value') : tempo)
        for (const automation of automations) tempo = get(automation, 'value') ?? tempo
    }
    const tempoAtEnd = index => {
        const automations = get(masterBars[index], 'tempoAutomations') ?? []
        return automations.length ? get(automations.at(-1), 'value') : tempos[index]
    }
    const output = clone(original)
    const selectedTrack = clone(track)
    set(output, 'tracks', [selectedTrack])
    set(output, 'tempo', tempos[measures[0] - 1])
    set(output, 'masterBars', sequence.map((entry, index) => {
        const sourceIndex = entry.source - 1
        const bar = clone(masterBars[sourceIndex])
        set(bar, 'index', index)
        // Explicit selection is linear: do not jump through original repeats.
        set(bar, 'isRepeatStart', false)
        set(bar, 'repeatCount', 0)
        set(bar, 'alternateEndings', 0)
        set(bar, 'directions', [])
        const previous = sequence[index - 1]
        const discontinuity = !previous || previous.rest || entry.source !== previous.source + 1
        let automations = entry.rest ? [] : (get(bar, 'tempoAutomations') ?? [])
        if ((entry.rest || discontinuity) && !automations.some(a => Number(get(a, 'ratioPosition') ?? 0) === 0)) {
            // AlphaTab AutomationType.Tempo is 0.
            automations = [{ type: 0, value: entry.rest ? tempoAtEnd(sourceIndex) : tempos[sourceIndex], ratioPosition: 0, isLinear: false }, ...automations]
        }
        set(bar, 'tempoAutomations', automations)
        return bar
    }))
    for (const [staffIndex, staff] of get(selectedTrack, 'staves').entries()) {
        const bars = get(staff, 'bars')
        set(staff, 'bars', sequence.map((entry, index) => {
            const source = bars[entry.source - 1]
            if (!source) throw new Error('The selected track has missing measures.')
            const bar = clone(source)
            set(bar, 'index', index)
            const previous = sequence[index - 1], next = sequence[index + 1]
            const incoming = previous && !previous.rest && entry.source === previous.source + 1
            const outgoing = next && !next.rest && next.source === entry.source + 1
            for (const [voiceIndex, voice] of get(bar, 'voices').entries()) {
                if (entry.rest) {
                    // A whole-bar rest is represented by a single whole rest beat.
                    set(voice, 'beats', [{ duration: 1, notes: [], isEmpty: false }])
                    continue
                }
                const beats = get(voice, 'beats')
                for (const [beatIndex, beat] of beats.entries()) {
                    // Preserve AlphaTab's empty secondary voice placeholders unchanged.
                    if (fragment && voiceIndex > 0) continue
                    const position = { measure: entry.source, beat: beatIndex }
                    if (fragment && !containsFragment(fragment, position)) {
                        // Grace beats borrow time from their principal beat; do not turn them into full rests.
                        if (get(beat, 'graceType')) continue
                        // Only rhythmic information is needed for an excluded beat.
                        const rest = {}
                        for (const field of ['duration', 'dots', 'tupletNumerator', 'tupletDenominator']) {
                            if (get(beat, field) !== undefined) set(rest, field, get(beat, field))
                        }
                        set(rest, 'notes', [])
                        set(rest, 'isEmpty', false)
                        beats[beatIndex] = rest
                        continue
                    }
                    const sourceBeat = score.tracks[trackIndex]?.staves?.[staffIndex]?.bars?.[entry.source - 1]?.voices?.[voiceIndex]?.beats?.[beatIndex]
                    for (const [noteIndex, note] of (get(beat, 'notes') ?? []).entries()) {
                        if (get(note, 'isTieDestination')) {
                            const sourceNote = sourceBeat?.notes?.[noteIndex]
                            const origin = sourceNote?.tieOrigin?.beat
                            const originMeasure = origin?.voice?.bar?.index + 1
                            // A tie can only refer to a preceding retained beat in the
                            // same contiguous run of source measures.
                            let runStart = index
                            while (runStart > 0 && !sequence[runStart - 1].rest &&
                                sequence[runStart - 1].source + 1 === sequence[runStart].source) runStart--
                            const hasOrigin = origin && (fragment
                                ? containsFragment(fragment, { measure: originMeasure, beat: origin.index })
                                : originMeasure >= sequence[runStart].source && originMeasure <= entry.source)
                            if (!hasOrigin) {
                                // Follow chained ties to the actual attack for useful guidance.
                                let attack = sourceNote?.tieOrigin
                                const seen = new Set()
                                while (attack?.tieOrigin && !seen.has(attack)) {
                                    seen.add(attack)
                                    attack = attack.tieOrigin
                                }
                                const attackMeasure = attack?.beat?.voice?.bar?.index + 1
                                const location = Number.isFinite(attackMeasure) ? ' in measure ' + attackMeasure : ''
                                const fret = Number.isInteger(attack?.fret) ? ' (fret ' + attack.fret + ')' : ''
                                throw new Error('A tied note in measure ' + entry.source + ' continues a note outside your selection. Select from the original attack' + location + fret + ', or start after the tie.')
                            }
                        }
                        if (fragment && comparePositions(position, fragment.start) === 0) {
                            set(note, 'isHammerPullDestination', false)
                        }
                        if (fragment && comparePositions(position, fragment.end) === 0) {
                            set(note, 'isHammerPullOrigin', false)
                            if ([1, 2].includes(get(note, 'slideOutType'))) set(note, 'slideOutType', 0)
                        }
                        if (!fragment && !incoming && beatIndex === 0) {
                            set(note, 'isHammerPullDestination', false)
                        }
                        if (!outgoing && beatIndex === beats.length - 1) {
                            set(note, 'isHammerPullOrigin', false)
                            // Shift and legato slides require a destination.
                            if ([1, 2].includes(get(note, 'slideOutType'))) set(note, 'slideOutType', 0)
                        }
                    }
                }
                if (fragment && voiceIndex === 0) {
                    set(voice, 'beats', beats.filter((beat, beatIndex) => !get(beat, 'graceType') || containsFragment(fragment, { measure: entry.source, beat: beatIndex })))
                }
            }
            return bar
        }))
    }
    return converter.jsonToScore(JSON.stringify(output), settings)
}

function comparePositions(a, b) {
    return a.measure - b.measure || a.beat - b.beat
}

export function fragmentFromHighlight(track, event) {
    const position = beat => {
        const bar = beat?.voice?.bar
        const original = track?.staves?.[0]?.bars?.[bar?.index]?.voices?.[0]?.beats?.[beat?.index]
        if (!original || (original !== beat && (original.id == null || original.id !== beat.id))) return null
        return { measure: bar.index + 1, beat: beat.index }
    }
    const a = position(event?.startBeat), b = position(event?.endBeat)
    if (!a || !b) return null
    return comparePositions(a, b) <= 0 ? { start: a, end: b } : { start: b, end: a }
}

export function fragmentMeasures(fragment) {
    return Array.from({ length: fragment.end.measure - fragment.start.measure + 1 }, (_, i) => fragment.start.measure + i)
}

function containsFragment(fragment, position) {
    return comparePositions(position, fragment.start) >= 0 && comparePositions(position, fragment.end) <= 0
}

function validateFragment(track, fragment) {
    if (track?.staves?.length !== 1 || comparePositions(fragment.start, fragment.end) > 0 ||
        fragment.end.measure - fragment.start.measure >= 1000) {
        throw new Error('Fragment selection supports one staff and up to 1000 measures.')
    }
    for (const measure of fragmentMeasures(fragment)) {
        const bar = track.staves[0].bars[measure - 1]
        if (!bar?.voices?.[0]) throw new Error('Missing primary voice in measure ' + measure + '.')
        // Guitar Pro commonly stores unused voice slots with empty placeholder beats.
        if (bar.voices.slice(1).some(voice => voice.beats.some(beat => beat.notes?.length))) {
            throw new Error('Measure ' + measure + ' contains notes in a secondary voice; fragment import does not yet support polyphonic voices.')
        }
        // Grace notes inside the fragment remain native AlphaTab beats.
        // Only reject a boundary that leaves a selected ornament without its principal beat.
        const beats = bar.voices[0].beats
        for (let index = 0; index < beats.length; index++) {
            if (!beats[index].graceType || !containsFragment(fragment, { measure, beat: index })) continue
            let principal = index + 1
            while (principal < beats.length && beats[principal].graceType) principal++
            if (principal >= beats.length || !containsFragment(fragment, { measure, beat: principal })) {
                throw new Error('The selection ends on a grace note in measure ' + measure + '. Extend it to include the following main note.')
            }
        }
    }
    for (const p of [fragment.start, fragment.end]) {
        if (!track.staves[0].bars[p.measure - 1]?.voices[0]?.beats[p.beat]) throw new Error('Invalid fragment boundary.')
    }
}

// The player range is authoritative after a native drag. Its end is exclusive.
export function fragmentFromPlaybackRange(api, track, trackIndex) {
    const range = api.playbackRange
    if (!range || !api.tickCache || !Number.isFinite(range.startTick) ||
        !Number.isFinite(range.endTick) || range.endTick <= range.startTick) return null
    const tracks = new Set([trackIndex])
    const startBeat = api.tickCache.findBeat(tracks, range.startTick)?.currentBeat
    const endBeat = api.tickCache.findBeat(tracks, range.endTick - 1)?.currentBeat
    return fragmentFromHighlight(track, { startBeat, endBeat })
}
