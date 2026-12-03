/* APP DEFAULTS */
/* ESTE ARCHIVO CONTIENE SOLAMENTE ESTADO TRANSVERSAL DE LA APP */
import {
    DEFAULT_SESSION_MODE,
    getDefaultSessionMode,
} from './session-preferences.js'

export function defaultSteps() {
    return [
        {
            name: 'Alternate Picking',
            bpm: 100,
            mode: 'classic',
            duration_seconds: null,
            time_signature_numerator: 4,
            time_signature_denominator: 4,
        },
        {
            name: 'Legato',
            bpm: 80,
            mode: 'drill',
            duration_seconds: 60,
            time_signature_numerator: 4,
            time_signature_denominator: 4,
        },
    ]
}

export function defaultMetronome(
    mode = DEFAULT_SESSION_MODE
) {
    return {
        bpm: 100,
        mode,
        duration_seconds: 60,
        time_signature_numerator: 4,
        time_signature_denominator: 4,
    }
}

/* LIMITS */
export const MIN_BPM = 30
export const MAX_BPM = 400

export const DEFAULT_EXERCISE_COUNT_LIMIT = 10
export const DEFAULT_EXERCISE_DURATION_LIMIT = 300

export function state(practiceContext = null) {
    const configuredExerciseCountLimit =
        Number(
            practiceContext
                ?.limits
                ?.exercise_count
        )

    const configuredExerciseDurationLimit =
        Number(
            practiceContext
                ?.limits
                ?.exercise_duration_seconds
        )

    const maxSteps =
        Number.isInteger(
            configuredExerciseCountLimit
        )
        && configuredExerciseCountLimit > 0
            ? configuredExerciseCountLimit
            : DEFAULT_EXERCISE_COUNT_LIMIT

    const maxExerciseDurationSeconds =
        Number.isInteger(
            configuredExerciseDurationLimit
        )
        && configuredExerciseDurationLimit > 0
            ? configuredExerciseDurationLimit
            : DEFAULT_EXERCISE_DURATION_LIMIT

    const practiceMode = practiceContext?.mode === 'playlist'
        ? 'playlist'
        : 'routine'

    const activeRoutine =
        practiceContext?.active_routine ?? null

    const activePlaylist =
        practiceContext?.active_playlist ?? null

    const inferredPersistenceMode =
        activeRoutine?.id || activePlaylist?.id
            ? 'server'
            : 'local'

    const requestedPersistenceMode =
        practiceContext?.persistence

    const persistenceMode = [
        'local',
        'server',
        'template',
    ].includes(requestedPersistenceMode)
        ? requestedPersistenceMode
        : inferredPersistenceMode

    const usesServerPersistence =
        persistenceMode === 'server'

    const usesLocalPersistence =
        persistenceMode === 'local'

    const isTemplatePlayback =
        persistenceMode === 'template'

    const contextQueue =
        Array.isArray(practiceContext?.queue)
            ? practiceContext.queue
            : []

    const practiceGroups =
        Array.isArray(practiceContext?.groups)
            ? practiceContext.groups
            : []

    const initialSteps = usesLocalPersistence
        ? defaultSteps()
        : contextQueue

    const initialStep = initialSteps[0] ?? null

    const askBeforeImportingFreeExercises =
        practiceContext
            ?.preferences
            ?.ask_before_importing_free_exercises
        !== false

    // Node.js tests have no window; only browser navigation uses URL panels.
    const requestedPanel = typeof window === 'undefined'
        ? null
        : new URLSearchParams(window.location.search).get('panel')

    const canUseCreativeSessions =
        practiceContext?.capabilities?.creative_sessions === true

    const defaultSessionMode =
        getDefaultSessionMode()

    const initialMetronome = {
        ...defaultMetronome(
            defaultSessionMode
        ),

        ...(initialStep && {
            bpm: Number(initialStep.bpm),

            time_signature_numerator:
                Number(
                    initialStep.time_signature_numerator
                    ?? 4
                ),

            time_signature_denominator:
                Number(
                    initialStep.time_signature_denominator
                    ?? 4
                ),
        }),
    }

    return {
        // PRACTICE MODE
        canUseCreativeSessions,

        practiceMode,

        activeRoutine,
        activePlaylist,

        practiceGroups,

        practiceQueue:
            practiceMode === 'playlist'
                ? contextQueue
                : [],

        /*
         * Solamente Routine Mode puede modificar ejercicios
         * desde el panel principal.
         *
         * Free/localStorage también sigue siendo Routine Mode.
         */
        canManageExercises:
            practiceMode === 'routine'
            && !isTemplatePlayback,

        // Viewing and playing tablatures remains available to everyone.
        // Only authorized accounts may open the authoring tools.
        canCreateTablatures:
            practiceContext?.capabilities?.tablature_creation === true
            && practiceMode === 'routine'
            && !isTemplatePlayback,

        usesServerPersistence,

        // EXERCISE LIMITS
        practicePreviewSeconds: practiceContext?.limits?.practice_preview_seconds ?? null,
        previewLimitForStep(step) {
            return step && (this.isTemplatePlayback || step.from_public_routine === true)
                ? this.practicePreviewSeconds
                : null
        },
        maxSteps,
        maxExerciseDurationSeconds,

        /*
         * El reproductor existente puede seguir trabajando
         * con steps sin conocer todavía Playlist Mode.
         */
        steps: initialSteps,

        currentIndex: 0,

        // METRONOME
        defaultSessionMode,
        metronome: initialMetronome,
        isPlaying: false,

        // FREE EXERCISE IMPORT PREFERENCE
        askBeforeImportingFreeExercises,
        localRoutineImportDontAskAgain: false,
        localRoutineImportPreferenceBusy: false,

        // NAVIGATION
        activeTab: requestedPanel === 'creative' && canUseCreativeSessions
            ? 'sessions'
            : 'exercises',

        // PICKING OPTIONS
        minutesOptions: [0, 1, 2, 3, 4, 5],

        secondsOptions:
            Array.from(
                { length: 60 },
                (_, i) => i
            ),

        bpmOptions: Array.from({ length: MAX_BPM - MIN_BPM + 1 }, (_, i) => i + MIN_BPM),

        // CONFIRMATION
        confirmModal: {
            isOpen: false,
            title: '',
            message: '',
            confirmLabel: 'Confirm',
            action: null
        },

        persistenceMode,
        usesServerPersistence,
        usesLocalPersistence,
        isTemplatePlayback,
    }
}
