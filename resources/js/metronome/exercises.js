import { DEFAULT_EXERCISE_DURATION_LIMIT } from "./state.js";
import { tablatureEditorMethods } from "./tablature-editor-controller.js";
import { tabEditor } from "./tab-editor.js";
import { createTabDraft } from "./alphatab/tab-editor.js";

export function exercises() {
    return {
        mobileExpandedIndex: 0,
        tabEditorOpen: false,
        tabEditorEditingIndex: null,
        tabEditorSaving: false,
        tabUndoHistory: [],
        tabRedoHistory: [],
        tabDraft: createTabDraft(),
        tabFullMusicXml: null,
        tabFullGuitarPro: null,
        tabSelectedIndex: 0,
        tabInsertAtBar: false,
        tabSelectedIndices: [],
        tabSelectionAnchor: null,
        tabDigitPending: null,
        tabDigitTimer: null,

        // EXERCISE STATE
        activeExerciseIndex: null,

        // EXERCISE FORM
        stepFormMode: "create",
        stepFormIndex: null,
        isStepFormOpen: false,

        stepForm: {
            name: "",
            bpm: 100,
            mode: "drill",
            duration_seconds: 60,
            time_signature_numerator: 4,
            time_signature_denominator: 4,
        },

        stepFormMinutes: 1,
        stepFormSeconds: 0,

        stepFormInitial: null,
        stepFormOpenedAt: null,

        // PLAYBACK FLOW
        autoAdvance: typeof localStorage === 'undefined'
            ? true
            : localStorage.getItem('pulse_meter_auto_advance') !== 'false',
        isWaitingForNextExercise: false,
        nextExerciseIndex: null,

        // PRACTICE REVIEW
        isPracticeReviewOpen: false,
        practiceFeeling: null,
        practiceFeelingConfirmation: "",

        // MOBILE EXERCISE ACTIONS
        exerciseActionBusy: false,
        deletedExerciseUndo: null,
        deletedExerciseUndoTimer: null,

        clearDeletedExerciseUndo() {
            clearTimeout(this.deletedExerciseUndoTimer);
            this.deletedExerciseUndoTimer = null;
            this.deletedExerciseUndo = null;
        },

        async undoDeletedExercise() {
            const pending = this.deletedExerciseUndo;
            if (!pending || this.exerciseActionBusy) return;
            this.exerciseActionBusy = true;
            try {
                let restored = pending.step;
                if (this.usesServerPersistence) {
                    restored = await this.restoreDeletedRoutineStep(pending.token);
                    if (!restored) return;
                }
                const index = Math.min(pending.index, this.steps.length);
                this.steps.splice(index, 0, restored);
                if (!this.usesServerPersistence) this.saveToLocalStorage();
                if (this.mobileExpandedIndex >= index) this.mobileExpandedIndex++;
                this.clearDeletedExerciseUndo();
            } finally {
                this.exerciseActionBusy = false;
            }
        },
        mobileExerciseKeyCounter: 0,

        mobileExerciseKey(step) {
            const currentKey = step._mobileExerciseKey;
            const currentIndex = this.steps.indexOf(step);

            // Old local routines and duplicated steps can contain repeated
            // keys. Keep the first occurrence and re-key later duplicates.
            const hasEarlierOwner = currentKey && this.steps.some(
                (other, index) =>
                    index < currentIndex &&
                    other._mobileExerciseKey === currentKey
            );

            if (!currentKey || hasEarlierOwner) {
                let nextKey;

                do {
                    nextKey = `local-${++this.mobileExerciseKeyCounter}`;
                } while (
                    this.steps.some(other =>
                        other !== step &&
                        other._mobileExerciseKey === nextKey
                    )
                );

                step._mobileExerciseKey = nextKey;
            }

            return step._mobileExerciseKey;
        },

        async duplicateMobileExercise(index) {
            if (this.exerciseActionBusy || this.isPlaying || this.isWaitingForNextExercise || this.steps.length >= this.maxSteps) return;
            const source = this.steps[index];
            if (!source) return;
            // A legacy local tablature remains playable, but Free cannot author copies.
            if (this.hasAlphaTabPattern(source) && !this.canCreateTablatures) return;

            this.exerciseActionBusy = true;
            try {
                let copy;
                if (this.usesServerPersistence) {
                    copy = await this.performRoutineStepAction(source.id, 'duplicate', 'POST');
                } else {
                    copy = { ...source, name: source.name + ' (copy)', id: undefined, origin: 'custom' };
                }
                if (!copy) return;
                this.steps.splice(index + 1, 0, copy);
                if (!this.usesServerPersistence) this.saveToLocalStorage();
                if (this.mobileExpandedIndex > index) this.mobileExpandedIndex++;
            } finally {
                this.exerciseActionBusy = false;
            }
        },

        async moveMobileExercise(index, direction) {
            if (this.exerciseActionBusy || this.isPlaying || this.isWaitingForNextExercise) return;
            const target = index + direction;
            if (target < 0 || target >= this.steps.length) return;
            const step = this.steps[index];
            this.exerciseActionBusy = true;
            try {
                if (this.usesServerPersistence) {
                    const result = await this.performRoutineStepAction(step.id, 'move', 'PATCH', { direction: direction < 0 ? 'up' : 'down' });
                    if (!result) return;
                }
                this.steps.splice(index, 1);
                this.steps.splice(target, 0, step);
                if (!this.usesServerPersistence) this.saveToLocalStorage();
                if (this.mobileExpandedIndex === index) this.mobileExpandedIndex = target;
                else if (this.mobileExpandedIndex === target) this.mobileExpandedIndex = index;
            } finally {
                this.exerciseActionBusy = false;
            }
        },

        getExerciseOrigin(step) {
            return step?.origin === "custom" ? "custom" : "preset";
        },

        hasAlphaTabPattern(step) {
            return (
                (typeof step?.alpha_tex === "string" && step.alpha_tex.trim() !== "") ||
                (typeof step?.musicxml_source === "string" && step.musicxml_source.trim() !== "") ||
                (typeof step?.guitarpro_source === "string" && step.guitarpro_source.trim() !== "")
            );
        },

        syncActiveExerciseBpm(step, index, bpm) {
            const nextBpm = Number(bpm);

            this.metronome.bpm = nextBpm;

            if (this.hasAlphaTabPattern(step)) {
                this.stopMetronome();

                window.dispatchEvent(
                    new CustomEvent("alphatab:set-bpm", {
                        detail: {
                            index,
                            bpm: nextBpm,
                        },
                    }),
                );

                return;
            }

            this.startMetronome(nextBpm);
        },

        getStepFormPayload() {
            const duration =
                Number(this.stepFormMinutes) * 60 +
                Number(this.stepFormSeconds);

            return {
                name: this.stepForm.name,
                bpm: Number(this.stepForm.bpm),

                time_signature_numerator: Number(
                    this.stepForm.time_signature_numerator ?? 4,
                ),

                time_signature_denominator: Number(this.stepForm.time_signature_denominator ?? 4),

                mode: this.stepForm.mode,

                duration_seconds:
                    this.stepForm.mode === "drill" ? Math.max(1, Math.min(duration, this.stepFormDurationLimit)) : null,
                ...(this.stepForm.alpha_tex !== undefined ? { alpha_tex: this.stepForm.alpha_tex } : {}),
            };
        },

        getChangedStepFields(previous, current) {
            if (!previous) {
                return [];
            }

            return [
                "name",
                "bpm",
                "time_signature_numerator",
                "time_signature_denominator",
                "mode",
                "duration_seconds",
            ].filter((field) => {
                return previous[field] !== current[field];
            });
        },

        async removeStep(index) {
            if (this.steps.length <= 1) {
                return false;
            }

            const step = this.steps[index];

            if (!step) {
                return false;
            }

            let deletion = null;
            if (this.usesServerPersistence) {
                if (!step.id) return false;
                deletion = await this.destroyRoutineStep(step.id);
                if (!deletion?.undo_token) return false;
            }

            this.clearDeletedExerciseUndo();
            this.steps.splice(index, 1);
            this.deletedExerciseUndo = { step: { ...step }, index, token: deletion?.undo_token ?? null };
            this.deletedExerciseUndoTimer = setTimeout(() => this.clearDeletedExerciseUndo(), 8000);
            if (this.mobileExpandedIndex === index) this.mobileExpandedIndex = Math.min(index, this.steps.length - 1);
            else if (this.mobileExpandedIndex > index) this.mobileExpandedIndex--;

            if (index < this.currentIndex) {
                this.currentIndex -= 1;
            }

            if (this.currentIndex > this.steps.length - 1) {
                this.currentIndex = this.steps.length - 1;
            }

            if (!this.usesServerPersistence) {
                this.saveToLocalStorage();
            }

            this.$nextTick(() => {
                window.dispatchEvent(new Event("picker:sync"));
            });

            return true;
        },

        resetStepForm() {
            this.stepFormMode = "create";
            this.stepFormIndex = null;

            this.stepForm = {
                name: `Exercise ${this.steps.length + 1}`,
                bpm: this.metronome.bpm,
                mode: "drill",
                duration_seconds: Math.min(60, this.stepFormDurationLimit),
                time_signature_numerator: 4,
                time_signature_denominator: 4,
            };

            this.stepFormMinutes = Math.floor(this.stepForm.duration_seconds / 60);
            this.stepFormSeconds = this.stepForm.duration_seconds % 60;

            this.stepFormInitial = this.getStepFormPayload();
        },

        ...tablatureEditorMethods(),
        ...tabEditor(),

        // MODALS
        openAddStepModal() {
            if (this.steps.length >= this.maxSteps) {
                return;
            }

            this.resetStepForm();
            this.openStepFormModal();

            /* TRACKEAR EVENTO */
            this.track("exercise_form_opened", {
                mode: "create",
            });
        },

        openEditStepModal(index) {
            const step = this.steps[index];

            if (!step) {
                return;
            }

            this.stepFormMode = "edit";
            this.stepFormIndex = index;

            this.stepForm = {
                name: step.name,
                bpm: Number(step.bpm),
                time_signature_numerator: Number(
                    step.time_signature_numerator ?? 4,
                ),

                time_signature_denominator: Number(
                    step.time_signature_denominator ?? 4,
                ),
                mode: step.mode,
                duration_seconds: Number(step.duration_seconds ?? 60),
            };

            this.stepFormMinutes = Math.floor(
                Math.min(this.stepForm.duration_seconds, this.stepFormDurationLimit) / 60,
            );
            this.stepFormSeconds = Math.min(this.stepForm.duration_seconds, this.stepFormDurationLimit) % 60;
            this.stepFormInitial = this.getStepFormPayload();

            this.openStepFormModal();

            this.track("exercise_form_opened", {
                mode: "edit",
                exercise_origin: this.getExerciseOrigin(step),
                exercise_index: index,
            });
        },

        openStepFormModal() {
            this.stepFormOpenedAt = Date.now();

            this.$nextTick(() => {
                this.isStepFormOpen = true;
                this.$refs.stepDialog.showModal();

                requestAnimationFrame(() => {
                    window.dispatchEvent(new Event("picker:sync"));
                });
            });
        },

        closeStepFormModal(trackCancellation = true) {
            if (trackCancellation && this.isStepFormOpen) {
                const currentPayload = this.getStepFormPayload();

                const changedFields = this.getChangedStepFields(
                    this.stepFormInitial,
                    currentPayload,
                );

                const properties = {
                    mode: this.stepFormMode,
                    changed_fields: changedFields,
                    time_open_seconds: this.stepFormOpenedAt
                        ? Math.round(
                              (Date.now() - this.stepFormOpenedAt) / 1000,
                          )
                        : 0,
                };

                if (
                    this.stepFormMode === "edit" &&
                    this.stepFormIndex !== null
                ) {
                    properties.exercise_origin = this.getExerciseOrigin(
                        this.steps[this.stepFormIndex],
                    );

                    properties.exercise_index = this.stepFormIndex;
                }

                if (changedFields.length > 0) {
                    this.track("exercise_edit_abandoned", properties);
                } else {
                    this.track("exercise_form_cancelled", properties);
                }
            }

            this.isStepFormOpen = false;
            this.$refs.stepDialog.close();

            this.stepFormOpenedAt = null;
        },

        openDeleteStepModal(index) {
            if (this.steps.length <= 1) {
                return;
            }

            const step = this.steps[index];

            if (!step) {
                return;
            }

            this.openConfirmModal({
                title: "Delete exercise?",
                message: `"${step.name}" will be permanently removed from this routine.`,
                confirmLabel: "Delete",

                action: () => {
                    return this.removeStep(index);
                },
            });
        },

        async saveStepForm() {
            const payload = this.getStepFormPayload();

            let analyticsEvent = null;
            let analyticsProperties = {};

            if (this.stepFormMode === "edit") {
                if (this.stepFormIndex === null) {
                    return;
                }

                const existingStep = this.steps[this.stepFormIndex];

                if (!existingStep) {
                    return;
                }

                const previousOrigin = this.getExerciseOrigin(existingStep);

                const changedFields = this.getChangedStepFields(
                    this.stepFormInitial,
                    payload,
                );

                let updatedStep;

                if (this.usesServerPersistence) {
                    updatedStep = await this.updateRoutineStep(
                        existingStep.id,
                        payload,
                    );

                    if (!updatedStep) {
                        return;
                    }
                } else {
                    updatedStep = {
                        ...existingStep,
                        ...payload,
                        origin: "custom",
                    };
                }

                this.steps.splice(this.stepFormIndex, 1, updatedStep);

                const isActiveExercise =
                    this.activeExerciseIndex === this.stepFormIndex &&
                    this.isPlaying;

                if (isActiveExercise) {
                    const playbackConfigurationChanged =
                        changedFields.includes("mode") ||
                        changedFields.includes("duration_seconds") ||
                        changedFields.includes("time_signature_numerator") ||
                        changedFields.includes("time_signature_denominator");

                    if (playbackConfigurationChanged) {
                        this.stop("exercise_changed");
                    } else if (changedFields.includes("bpm")) {
                        this.syncActiveExerciseBpm(
                            updatedStep,
                            this.stepFormIndex,
                            payload.bpm,
                        );
                    }
                }

                // The score stays mounted when the exercise settings change.
                // Refresh idle notation after Alpine has updated its data bindings.
                if (changedFields.includes("bpm") &&
                    this.hasAlphaTabPattern(updatedStep) &&
                    !(this.activeExerciseIndex === this.stepFormIndex && this.isPlaying)) {
                    const index = this.stepFormIndex;
                    const bpm = Number(updatedStep.bpm);

                    this.$nextTick(() => {
                        window.dispatchEvent(
                            new CustomEvent("alphatab:set-bpm", {
                                detail: { index, bpm, renderTempo: true },
                            }),
                        );
                    });
                }

                if (changedFields.length > 0) {
                    analyticsEvent =
                        previousOrigin === "preset"
                            ? "exercise_customized"
                            : "exercise_updated";

                    analyticsProperties = {
                        exercise_index: this.stepFormIndex,
                        previous_origin: previousOrigin,
                        exercise_origin: "custom",
                        changed_fields: changedFields,
                        bpm: payload.bpm,
                        exercise_mode: payload.mode,
                        duration_seconds: payload.duration_seconds,
                    };
                }
            } else {
                if (this.steps.length >= this.maxSteps) {
                    return;
                }

                let createdStep;

                if (this.usesServerPersistence) {
                    createdStep = await this.storeRoutineStep(payload);

                    if (!createdStep) {
                        return;
                    }
                } else {
                    createdStep = {
                        ...payload,
                        position: this.steps.length,
                        origin: "custom",
                    };
                }

                this.steps.push(createdStep);

                analyticsEvent = "exercise_created";

                analyticsProperties = {
                    exercise_index: this.steps.length - 1,
                    exercise_origin: createdStep.origin,
                    bpm: createdStep.bpm,
                    exercise_mode: createdStep.mode,
                    duration_seconds: createdStep.duration_seconds,
                    exercise_count: this.steps.length,
                };
            }

            if (!this.usesServerPersistence) {
                this.saveToLocalStorage();
            }

            if (analyticsEvent) {
                this.track(analyticsEvent, analyticsProperties);
            }

            // false evita que guardar sea registrado
            // también como una cancelación.
            this.closeStepFormModal(false);

            this.$nextTick(() => {
                window.dispatchEvent(new Event("picker:sync"));
            });

            this.resetStepForm();
        },

        // EXERCISES
        startExercise(index) {
            if (window.dorelogTrialExpiryPending) return;
            const step = this.steps[index];

            if (!step) {
                return;
            }

            // Keep the mobile card in sync with manual and automatic playback.
            this.mobileExpandedIndex = index

            const previewLimit = this.previewLimitForStep?.(step);
            const configuredDuration = previewLimit
                ? Math.min(previewLimit, step.mode === 'drill' ? Number(step.duration_seconds ?? 60) : previewLimit)
                : step.mode === 'drill' ? Number(step.duration_seconds ?? 60) : null

            /*
             * Esto pertenece al contexto del ejercicio,
             * no al motor general.
             */
            this.currentIndex = index;
            this.activeTab = "exercises";

            this.metronome.time_signature_numerator = Number(
                step.time_signature_numerator ?? 4,
            );

            this.metronome.time_signature_denominator = Number(
                step.time_signature_denominator ?? 4,
            );

            /*
             * Inicio compartido de cualquier reproducción.
             */
            this.startPlaybackSession({
                source: "exercise",
                mode: step.mode,
                bpm: step.bpm,
                duration: configuredDuration,
                exerciseIndex: index,
                useAlphaTab: this.hasAlphaTabPattern(step),
            });

            window.dispatchEvent(
                new CustomEvent("routine:exercise-active", {
                    detail: { index },
                }),
            );

            // Esto es por si hay auto advance y queremos activar tambien alphaTex
            this.$nextTick(() => {
                requestAnimationFrame(() => {
                    window.dispatchEvent(
                        new CustomEvent("alphatab:start-exercise", {
                            detail: {
                                index,
                            },
                        }),
                    );
                });
            });

            /*
             * Tracking específico del ejercicio.
             */
            const tracking = {
                source: "exercise",

                metronome_mode: step.mode,
                bpm: Number(step.bpm),

                configured_duration_seconds: configuredDuration,

                exercise_index: index,
                exercise_origin: this.getExerciseOrigin(step),

                // Compatibilidad temporal
                exercise_mode: step.mode,
            };

            if (this.hasAlphaTabPattern(step)) {
                this.pendingAlphaTabTracking = tracking;
            } else {
                this.beginPlaybackTracking(tracking);
            }
        },

        updateExerciseBpm(index, bpm) {
            const step = this.steps[index];

            if (!step) {
                return;
            }

            const nextBpm = Number(bpm);

            this.currentIndex = index;

            // Actualiza inmediatamente la interfaz.
            this.steps[index].bpm = nextBpm;
            this.steps[index].origin = "custom";

            // Guarda el cambio.
            if (this.usesServerPersistence) {
                this.queueRoutineStepUpdate(this.steps[index]);
            } else {
                this.saveToLocalStorage();
            }

            this.trackDebounced(
                `exercise-bpm-${step.id ?? index}`,
                "bpm_changed",
                {
                    source: "exercise",
                    exercise_index: index,
                    exercise_origin: "custom",
                    bpm: nextBpm,
                },
                700,
            );

            if (this.activeExerciseIndex === index && this.isPlaying) {
                this.syncActiveExerciseBpm(step, index, nextBpm);
            } else if (this.hasAlphaTabPattern(step)) {
                window.dispatchEvent(
                    new CustomEvent("alphatab:set-bpm", {
                        detail: {
                            index,
                            bpm: nextBpm,
                            renderTempo: true,
                        },
                    }),
                );
            }
        },

        updateExerciseName(index, name) {
            const step = this.steps[index];

            if (!step) {
                return;
            }

            this.steps[index].name = String(name);
            this.steps[index].origin = "custom";

            if (this.usesServerPersistence) {
                this.queueRoutineStepUpdate(this.steps[index]);
            } else {
                this.saveToLocalStorage();
            }
        },

        formatTime(seconds) {
            const value = Number(seconds ?? 0);

            const minutes = Math.floor(value / 60);
            const remainingSeconds = value % 60;

            return `${minutes}:${String(remainingSeconds).padStart(2, "0")}`;
        },

        getStepTimeLabel(step, index) {
            if (!step) {
                return "";
            }

            const previewLimit = this.previewLimitForStep?.(step);
            if (previewLimit) {
                const full = step.from_public_routine
                    ? step.original_duration_seconds
                    : step.mode === "drill" ? Number(step.duration_seconds ?? 60) : null;
                const preview = Math.min(previewLimit, step.mode === "drill" ? Number(step.duration_seconds ?? 60) : previewLimit);
                const remaining = this.activeExerciseIndex === index && this.isPlaying ? this.remaining ?? preview : preview;
                return `${this.formatTime(remaining)} preview / ${full === null ? "Classic" : this.formatTime(full)}`;
            }

            if (step.mode === "classic") {
                return "Classic";
            }

            if (this.activeExerciseIndex === index && this.isPlaying) {
                return this.formatTime(this.remaining ?? step.duration_seconds);
            }

            return this.formatTime(step.duration_seconds);
        },

        getActiveExerciseName() {
            if (this.activeExerciseIndex === null) {
                return "";
            }

            return this.steps[this.activeExerciseIndex]?.name ?? "";
        },

        getActiveExerciseTimeLabel() {
            if (this.activeExerciseIndex === null) {
                return "";
            }

            const step = this.steps[this.activeExerciseIndex];

            if (!step) {
                return "";
            }

            return this.getStepTimeLabel(step, this.activeExerciseIndex);
        },

        finishExerciseSession() {
            const completedStep = this.steps[this.activeExerciseIndex];

            if (completedStep) {
                this.track("exercise_completed", {
                    source: "exercise",
                    exercise_index: this.activeExerciseIndex,
                    exercise_origin: this.getExerciseOrigin(completedStep),
                    exercise_mode: completedStep.mode,
                    bpm: Number(completedStep.bpm),
                    duration_seconds:
                        completedStep.mode === "drill"
                            ? Number(completedStep.duration_seconds ?? 60)
                            : null,
                    auto_advance: Boolean(this.autoAdvance),
                });
            }

            if (!this.hasAlphaTabPattern(completedStep)) {
                this.playFinishSound();
            }

            if (!this.autoAdvance) {
                window.dispatchEvent(
                    new Event("routine:exercise-clear-active"),
                );

                this.stop("completed");
                return;
            }

            const nextIndex = this.activeExerciseIndex + 1;

            if (nextIndex >= this.steps.length) {
                window.dispatchEvent(
                    new Event("routine:exercise-clear-active"),
                );

                this.stop();
                this.currentIndex = 0;
                this.mobileExpandedIndex = 0;
                if (!this.isTemplatePlayback) this.openPracticeReviewModal();
                else { this.isWaitingForNextExercise = false; this.nextExerciseIndex = null; }
                return;
            }

            window.dispatchEvent(new CustomEvent("routine:exercise-clear-active", {
                detail: { resumeOnNext: true },
            }));

            this.stop("completed");

            // Show the upcoming exercise while waiting for Continue.
            this.mobileExpandedIndex = nextIndex

            this.nextExerciseIndex = nextIndex
            this.isWaitingForNextExercise = true

            this.$nextTick(() => {
                document.activeElement?.blur();
            });
        },

        continueToNextExercise() {
            if (!this.isWaitingForNextExercise) {
                return;
            }

            if (this.nextExerciseIndex === null) {
                return;
            }

            const index = this.nextExerciseIndex;

            this.isWaitingForNextExercise = false;
            this.nextExerciseIndex = null;

            this.startExercise(index);
        },

        openPracticeReviewModal() {
            this.isWaitingForNextExercise = false;
            this.nextExerciseIndex = null;

            this.practiceFeeling = null;
            this.practiceFeelingConfirmation = "";
            this.isPracticeReviewOpen = true;

            this.$nextTick(() => {
                document.activeElement?.blur();
            });
        },

        selectPracticeFeeling(value) {
            this.practiceFeeling = value;

            const confirmation = {
                estranged: "Some days feel detached. Still counts.",
                sad: "Heavy day. You still showed up.",
                happy: "Good. Keep that energy.",
                optimistic: "Nice. That means something is clicking.",
            };

            this.practiceFeelingConfirmation = confirmation[value] ?? "Logged";
        },

        closePracticeReviewModal() {
            this.isPracticeReviewOpen = false;
        },

        get stepFormDurationLimit() {
            const step = this.stepFormMode === "edit" ? this.steps[this.stepFormIndex] : null;
            return this.previewLimitForStep?.(step) ?? this.maxExerciseDurationSeconds ?? DEFAULT_EXERCISE_DURATION_LIMIT;
        },

        get stepFormMinutesOptions() {
            const maxDuration = Number(this.stepFormDurationLimit);

            const maxMinutes = Math.floor(maxDuration / 60);

            return Array.from(
                {
                    length: maxMinutes + 1,
                },
                (_, index) => index,
            );
        },

        get stepFormSecondsOptions() {
            const maxDuration = Number(this.stepFormDurationLimit);

            const selectedMinutes = Number(this.stepFormMinutes);

            const maxMinutes = Math.floor(maxDuration / 60);

            const remainingSeconds = maxDuration % 60;

            const maxSeconds =
                selectedMinutes >= maxMinutes ? remainingSeconds : 59;

            return Array.from(
                {
                    length: maxSeconds + 1,
                },
                (_, index) => index,
            );
        },

        normalizeStepFormDuration() {
            const maxDuration = Number(this.stepFormDurationLimit);

            const currentDuration =
                Number(this.stepFormMinutes) * 60 +
                Number(this.stepFormSeconds);

            const normalizedDuration = Math.min(currentDuration, maxDuration);

            this.stepFormMinutes = Math.floor(normalizedDuration / 60);

            this.stepFormSeconds = normalizedDuration % 60;
        },

        toggleRoutinePlayback() {
            if (this.isPlaying || this.isWaitingForNextExercise) {
                this.isWaitingForNextExercise = false;
                this.nextExerciseIndex = null;
                window.dispatchEvent(new Event("routine:exercise-clear-active"));
                this.stop();
                return;
            }

            if (this.steps.length > 0) {
                this.startRoutineOver();
            }
        },

        startRoutineOver() {
            this.stop("restart");

            this.currentIndex = 0;
            this.nextExerciseIndex = null;
            this.isWaitingForNextExercise = false;

            window.dispatchEvent(new Event("routine:exercise-clear-active"));

            this.$nextTick(() => {
                this.startExercise(0);
            });
        },
    };
}
