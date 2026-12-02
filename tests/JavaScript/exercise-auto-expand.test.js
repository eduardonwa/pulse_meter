import test from 'node:test'
import assert from 'node:assert/strict'
import { alphaTabExerciseControls } from '../../resources/js/metronome/alphatab/exercise-controls.js'

const active = index => ({ detail: { index } })

test('inline routine opens only the active exercise with notation', () => {
    const rows = Array.from({ length: 3 }, () => alphaTabExerciseControls())
    const activate = index => rows.forEach((row, i) => {
        row.syncActiveExercise(active(index), i, i !== 2)
    })
    activate(0)
    assert.deepEqual(rows.map(row => row.detailsOpen), [true, false, false])
    activate(1)
    assert.deepEqual(rows.map(row => row.detailsOpen), [false, true, false])
    activate(2)
    assert.deepEqual(rows.map(row => row.detailsOpen), [false, false, false])
    activate(0)
    rows[0].clearActiveExercise()
    assert.equal(rows[0].detailsOpen, false)
})

test('mobile viewer resumes after Continue only if previously open and preserves fullscreen', () => {
    const calls = []
    const makeMobile = () => Object.assign(alphaTabExerciseControls(), {
        $refs: { exerciseViewDialog: { open: false, close() { this.open = false } } },
        $nextTick() {},
        openMobileExerciseView(...args) { calls.push(args) },
    })
    const previous = makeMobile()
    const next = makeMobile()
    next.syncActiveExercise(active(1), 1, true)
    assert.equal(calls.length, 0)
    previous.$refs.exerciseViewDialog.open = true
    previous.viewFullscreen = true
    previous.clearActiveExercise({ detail: { resumeOnNext: true } })
    assert.equal(previous.$refs.exerciseViewDialog.open, false)
    const inline = alphaTabExerciseControls()
    inline.syncActiveExercise(active(1), 1, true)
    assert.equal(inline.detailsOpen, true)
    previous.syncActiveExercise(active(1), 0, true)
    next.syncActiveExercise(active(1), 1, true)
    assert.equal(calls.length, 1)
    assert.equal(calls[0][0], next.$refs.exerciseViewDialog)
    assert.equal(calls[0][5], true)
    next.syncActiveExercise(active(1), 1, true)
    assert.equal(calls.length, 1)
})
