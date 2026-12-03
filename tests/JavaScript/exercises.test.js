import assert from 'node:assert/strict'
import test from 'node:test'

import {
    exercises,
} from '../../resources/js/metronome/exercises.js'

global.window = new EventTarget()

global.CustomEvent = class CustomEvent extends Event {
    constructor(type, options = {}) {
        super(type)

        this.detail = options.detail
    }
}

function createEditingSession() {
    const session = exercises()

    const calls = {
        startMetronome: 0,
        stop: 0,
    }

    Object.assign(session, {
        steps: [
            {
                id: 1,
                name: 'Exercise 1',
                bpm: 100,
                time_signature_numerator: 4,
                time_signature_denominator: 4,
                mode: 'drill',
                duration_seconds: 60,
                origin: 'custom',
            },
        ],

        stepFormMode: 'edit',
        stepFormIndex: 0,

        stepForm: {
            name: 'Exercise 1',
            bpm: 100,
            time_signature_numerator: 4,
            time_signature_denominator: 4,
            mode: 'drill',
            duration_seconds: 60,
        },

        stepFormMinutes: 1,
        stepFormSeconds: 0,

        stepFormInitial: {
            name: 'Exercise 1',
            bpm: 100,
            time_signature_numerator: 4,
            time_signature_denominator: 4,
            mode: 'drill',
            duration_seconds: 60,
        },

        activeExerciseIndex: 0,
        isPlaying: true,
        usesServerPersistence: false,

        metronome: {
            bpm: 100,
        },

        startMetronome(bpm) {
            calls.startMetronome++
            this.metronome.bpm = bpm
        },

        stop(reason) {
            calls.stop++
            this.stopReason = reason
            this.isPlaying = false
        },

        saveToLocalStorage() {},
        track() {},
        closeStepFormModal() {},
        resetStepForm() {},
        $nextTick() {},
    })

    return {
        session,
        calls,
    }
}

test('changing the mode of the active exercise stops playback', async () => {
    const { session, calls } = createEditingSession()

    session.stepForm.mode = 'classic'

    await session.saveStepForm()

    assert.equal(calls.stop, 1)
    assert.equal(calls.startMetronome, 0)
    assert.equal(session.stopReason, 'exercise_changed')
    assert.equal(session.steps[0].mode, 'classic')
})

test('changing the duration of the active exercise stops playback', async () => {
    const { session, calls } = createEditingSession()

    session.stepFormMinutes = 2

    await session.saveStepForm()

    assert.equal(calls.stop, 1)
    assert.equal(calls.startMetronome, 0)
    assert.equal(session.stopReason, 'exercise_changed')
    assert.equal(session.steps[0].duration_seconds, 120)
})

test('renaming the active exercise does not interrupt playback', async () => {
    const { session, calls } = createEditingSession()

    session.stepForm.name = 'Warm Up'

    await session.saveStepForm()

    assert.equal(calls.stop, 0)
    assert.equal(calls.startMetronome, 0)
    assert.equal(session.isPlaying, true)
    assert.equal(session.steps[0].name, 'Warm Up')
})

test('changing only the BPM updates active playback', async () => {
    const { session, calls } = createEditingSession()

    session.stepForm.bpm = 140

    await session.saveStepForm()

    assert.equal(calls.stop, 0)
    assert.equal(calls.startMetronome, 1)
    assert.equal(session.metronome.bpm, 140)
    assert.equal(session.steps[0].bpm, 140)
})

test('changing BPM rerenders an already mounted idle AlphaTab exercise', () => {
    const session = exercises()

    Object.assign(session, {
        steps: [
            {
                id: 1,
                name: 'Exercise 1',
                bpm: 100,
                mode: 'drill',
                duration_seconds: 60,
                origin: 'preset',
                alpha_tex: '3.3 5.3',
            },
        ],
        currentIndex: 0,
        activeExerciseIndex: null,
        isPlaying: false,
        usesServerPersistence: false,
        saveToLocalStorage() {},
        trackDebounced() {},
    })

    let received = null

    window.addEventListener(
        'alphatab:set-bpm',
        event => {
            received = event.detail
        },
        { once: true }
    )

    session.updateExerciseBpm(0, 90)

    assert.deepEqual(received, {
        index: 0,
        bpm: 90,
        renderTempo: true,
    })
    assert.equal(session.steps[0].bpm, 90)
})

test('exercise payload includes its time signature', () => {
    const { session } =
        createEditingSession()

    session.stepForm.time_signature_numerator = 3
    session.stepForm.time_signature_denominator = 4

    const payload =
        session.getStepFormPayload()

    assert.equal(
        payload.time_signature_numerator,
        3
    )

    assert.equal(
        payload.time_signature_denominator,
        4
    )
})
test('Drill and Classic always start looping AlphaTab independently of preferences', () => {
    const previousWindow = global.window
    const previousAnimationFrame = global.requestAnimationFrame
    global.window = new EventTarget()
    global.requestAnimationFrame = callback => callback()

    const received = []
    window.addEventListener('alphatab:start-exercise', event => received.push(event.detail))

    try {
        for (const mode of ['drill', 'classic']) {
            const session = exercises()
            const step = {
                id: 1,
                name: 'Pattern',
                bpm: 120,
                mode,
                duration_seconds: 30,
                alpha_tex: '3.3 5.3',
            }
            let started = null
            Object.assign(session, {
                steps: [step],
                metronome: {},
                $nextTick(callback) { callback() },
                hasAlphaTabPattern() { return true },
                startPlaybackSession(options) { started = options },
                beginPlaybackTracking() {},
                getExerciseOrigin() { return 'custom' },
            })

            session.startExercise(0)

            assert.deepEqual(received.at(-1), { index: 0 })
            assert.equal(started.mode, mode)
            assert.equal(started.useAlphaTab, true)
            assert.equal(started.duration, mode === 'drill' ? 30 : null)
            assert.equal('loopAllExercises' in session, false)
        }
    } finally {
        global.window = previousWindow
        global.requestAnimationFrame = previousAnimationFrame
    }
})


test('saving idle exercise BPM refreshes mounted AlphaTab after bindings update', async () => {
    const { session } = createEditingSession()
    session.steps[0].alpha_tex = '3.3 5.3'
    session.isPlaying = false
    session.stepForm.bpm = 120

    const callbacks = []
    session.$nextTick = callback => callbacks.push(callback)
    const received = []
    const listener = event => received.push(event.detail)
    window.addEventListener('alphatab:set-bpm', listener)

    try {
        await session.saveStepForm()
        assert.equal(session.steps[0].bpm, 120)
        assert.deepEqual(received, [])

        for (const callback of callbacks) callback()

        assert.deepEqual(received, [
            { index: 0, bpm: 120, renderTempo: true },
        ])
    } finally {
        window.removeEventListener('alphatab:set-bpm', listener)
    }
})


test('personal exercise duration remains editable up to five minutes', () => {
    const { session } = createEditingSession()
    session.maxExerciseDurationSeconds = 300
    session.stepFormMinutes = 5
    session.stepFormSeconds = 0
    assert.equal(session.getStepFormPayload().duration_seconds, 300)
    session.stepFormMinutes = 6
    assert.equal(session.getStepFormPayload().duration_seconds, 300)
})

test('imported exercise form caps duration at 30 seconds', () => {
    const { session } = createEditingSession()
    session.steps[0].from_public_routine = true
    session.maxExerciseDurationSeconds = 300
    session.previewLimitForStep = step => step?.from_public_routine ? 30 : null
    session.stepFormMinutes = 2
    assert.equal(session.getStepFormPayload().duration_seconds, 30)
    assert.deepEqual(session.stepFormMinutesOptions, [0])
})
