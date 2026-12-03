export function playbackSession() {
    return {
        bpmChangeTimeoutId: null,
        timerId: null,
        remaining: null,
        playbackSource: null,
        pendingAlphaTabStart: null,
        pendingAlphaTabTracking: null,
        
        // SESSION CONTROLS
        toggle() {
            this.isPlaying ? this.stop() : this.startMetronomeSession()
        },

        startPlaybackSession({
            source,
            mode,
            bpm,
            duration = null,
            exerciseIndex = null,
            useAlphaTab = false,
        }) {
            /*
            * Cierra cualquier sesión anterior antes
            * de configurar la nueva.
            */
            this.stop('replaced')
            
            const normalizedBpm = Number(bpm)
            
            const previewLimit = Number(this.previewLimitForStep?.(this.steps?.[exerciseIndex]))
            const isPreview = source === 'exercise' && previewLimit > 0
            const normalizedDuration = isPreview
                ? Math.min(previewLimit, mode === 'drill' ? Math.max(1, Number(duration ?? 60) || 60) : previewLimit)
                : mode === 'drill' ? Number(duration ?? 60) : null
            if (isPreview) mode = 'drill'

            if (!useAlphaTab) {
                this.ensureAudioContext()
            }

            this.playbackSource = source
            this.activeExerciseIndex = exerciseIndex

            this.metronome.bpm = normalizedBpm
            this.metronome.mode = mode

            /*
            * No borramos la duración configurada al entrar
            * en Classic o Creative.
            */
            if (mode === 'drill') {
                this.metronome.duration_seconds = normalizedDuration
            }

            this.isPlaying = true

            // AlphaTab may need several seconds to initialize its SoundFont.
            // Keep Stop available, but don't start timing or analytics yet.
            this.pendingAlphaTabStart = useAlphaTab
                ? { index: exerciseIndex, duration: normalizedDuration, mode }
                : null

            if (!useAlphaTab) {
                this.startMetronome(normalizedBpm)
            }

            if (!useAlphaTab && mode === 'drill' && normalizedDuration !== null) {
                this.startTimer(normalizedDuration)
            }

            return {
                mode,
                bpm: normalizedBpm,
                duration: normalizedDuration,
            }
        },
        
        // Fired when AlphaTab confirms actual playback rather than when Start
        // was pressed. Only the matching, still-active exercise may start timing.
        handleAlphaTabScoreStarted(event) {
            const pending = this.pendingAlphaTabStart
            if (!pending) return

            const index = Number(event.detail?.element?.dataset.exerciseIndex)
            if (index !== pending.index
                || this.activeExerciseIndex !== pending.index
                || !this.isPlaying
                || this.playbackSource !== 'exercise') return

            this.pendingAlphaTabStart = null

            if (pending.mode === 'drill' && pending.duration !== null) {
                this.startTimer(pending.duration)
            }

            if (this.pendingAlphaTabTracking) {
                this.beginPlaybackTracking(this.pendingAlphaTabTracking)
                this.pendingAlphaTabTracking = null
            }
        },

        handleAlphaTabPlaybackError(event) {
            const pending = this.pendingAlphaTabStart
            if (!pending || Number(event.detail?.index) !== pending.index) return
            this.stop('audio_error')
        },

        startMetronomeSession() {
            const mode = this.metronome.mode

            const configuredDuration = mode === 'drill' ? Number(this.metronome.duration_seconds) : null

            this.startPlaybackSession({
                source: 'free',
                mode,
                bpm: this.metronome.bpm,
                duration: configuredDuration,
                exerciseIndex: null,
            })

            if (mode !== 'creative') {
                this.saveCurrentSession(mode)
            }

            this.beginPlaybackTracking({
                source: 'free_session',
                metronome_mode: mode,
                bpm: Number(this.metronome.bpm),
                configured_duration_seconds:
                    configuredDuration,
            })
        },
            
        restartMetronomeSession() {
            const wasPlaying = this.isPlaying
        
            this.stop()
            
            if (wasPlaying) {
                this.startMetronomeSession()
            }
        },

        stop(reason = 'user') {
            clearTimeout(this.bpmChangeTimeoutId)
            this.bpmChangeTimeoutId = null

            const wasPlaying = this.isPlaying

            if (wasPlaying) {
                this.endPlaybackTracking(reason)
            }

            /*
            * Detiene únicamente el motor de beats.
            */
            this.stopMetronome()

            /*
            * Detiene cualquier cuenta regresiva activa.
            */
            clearInterval(this.timerId)

            this.timerId = null
            this.isPlaying = false
            this.remaining = null
            this.activeExerciseIndex = null
            this.playbackSource = null
            this.pendingAlphaTabStart = null
            this.pendingAlphaTabTracking = null

            window.dispatchEvent(new Event('alphatab:stop'))
            if (wasPlaying && window.dorelogTrialExpiryPending) {
                window.dispatchEvent(new Event('trial:playback-stopped'))
            }
        },
        
        // BPM UPDATES
        handleCreativeBpmChange() {
            // Creative tempo changes should update playback, not save a practice session.
            if (this.isPlaying && this.metronome.mode === 'creative') {
                this.restartMetronome()
            }
        },

        handleBpmChange() {
            clearTimeout(this.bpmChangeTimeoutId)
        
            if (!this.isPlaying) {
                return
            }
            
            this.bpmChangeTimeoutId = setTimeout(() => {
                this.bpmChangeTimeoutId = null
                
                this.restartMetronome()
                
                this.saveCurrentSession()
            }, 500)
        },
        
        restartMetronome() {
            this.stopMetronome()
            this.startMetronome(this.metronome.bpm)
        },
        
        // TIMER FLOW
        startTimer(duration) {
            clearInterval(this.timerId)
            
            this.remaining = duration
        
            this.timerId = setInterval(() => {
                this.remaining--
            
            if (this.remaining <= 0) {
                this.finishCurrentTimedSession() }
            }, 1000)
        },
                
        finishCurrentTimedSession() {
            if (this.playbackSource === 'exercise') {
                this.finishExerciseSession()
                return
            }
            
            this.finishMetronomeSession()
        },
            
        // SESSION COMPLETION
        finishMetronomeSession() {
            this.stop()
            this.playFinishSound()
        },

        handleSessionModeChange(mode) {
            if (this.isPlaying) {
                this.stop('mode_changed')
            }

            this.metronome.mode = mode
            this.currentBeat = 1
            /*
            * Los controles del modo anterior podían estar ocultos
            * mediante x-show. Esperamos a que Alpine muestre
            * los controles del nuevo modo y sincronizamos sus pickers.
            */
            this.$nextTick(() => {
                requestAnimationFrame(() => {
                    window.dispatchEvent(
                        new Event('picker:sync')
                    )
                })
            })
        },
    }
}
