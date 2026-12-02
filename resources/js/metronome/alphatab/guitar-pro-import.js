import { parseGuitarProMeasures, buildGuitarProSelection, fragmentFromHighlight, fragmentMeasures, fragmentFromPlaybackRange } from './guitar-pro-selection.js'
import { fixAlphaTabMidiInfoGetter } from './fix-midi-info-getter.js'
import { installMidiReloadListener } from './midi-reload.js'

export function validateGuitarProFile(file) {
    if (!/\.(gp[34578]?|gpx)$/i.test(file.name) || !file.size || file.size > 5_000_000) {
        throw new Error('Choose a Guitar Pro file (.gp, .gp3, .gp4, .gp5 or .gpx) under 5 MB.')
    }
}

export function guitarProTracks(score) {
    return score.tracks.map((track, index) => ({ index, name: track.name || 'Track ' + (index + 1) }))
}

export function previewGuitarProTrack(api, score, index) {
    if (!Number.isInteger(index) || !score.tracks[index]) throw new Error('Invalid track')
    api.stop()
    api.renderScore(score, [index])
}

// Resolve the same native range for direct import and the rendered preview.
export function resolveGuitarProFragment(api, track, trackIndex, highlight) {
    if (!highlight && !api.playbackRange) return null
    const fragment = fragmentFromHighlight(track, highlight)
        ?? fragmentFromPlaybackRange(api, track, trackIndex)
    if (!fragment) throw new Error('Unable to identify the active fragment in this track. Re-select the notes.')
    return fragment
}

export function guitarProPreviewMethods() {
    // Keep native model and API outside Alpine's reactive proxy.
    let score = null
    let previewScore = null
    let alphaTab = null
    let previewKey = null
    let api = null
    let generation = 0
    let playWhenReady = false
    let restoreFullWhenReady = false
    let releaseScrollGuard = () => {}
    let finishScrollGuard = () => {}
    let nativeHighlight = null
    let editorScrollTop = 0

    // Keep the dialog at its pre-render position while the score grows.
    // Release immediately on deliberate navigation, so loading never traps scrolling.
    function guardRenderScroll(dialog) {
        releaseScrollGuard()
        if (!dialog) return
        const top = dialog.scrollTop
        const left = dialog.scrollLeft
        const host = dialog.querySelector('.tab-editor__guitar-pro-preview')
        const hostTop = host?.scrollTop ?? 0
        const hostLeft = host?.scrollLeft ?? 0
        let active = true
        let frame = 0
        let rendered = false
        let settledFrames = 0
        let previousHeight = -1
        const restore = () => {
            if (!active) return
            const target = Math.min(top, Math.max(0, dialog.scrollHeight - dialog.clientHeight))
            if (dialog.scrollTop !== target) dialog.scrollTop = target
            if (dialog.scrollLeft !== left) dialog.scrollLeft = left
            if (host) {
                if (host.scrollTop !== hostTop) host.scrollTop = hostTop
                if (host.scrollLeft !== hostLeft) host.scrollLeft = hostLeft
            }
        }
        const observer = new ResizeObserver(restore)
        observer.observe(dialog)
        if (host) observer.observe(host)
        dialog.addEventListener('scroll', restore, { passive: true })
        host?.addEventListener('scroll', restore, { passive: true })
        const events = ['wheel', 'touchstart', 'pointerdown', 'keydown']
        const release = () => {
            active = false
            cancelAnimationFrame(frame)
            observer.disconnect()
            dialog.removeEventListener('scroll', restore)
            host?.removeEventListener('scroll', restore)
            for (const event of events) dialog.removeEventListener(event, release, true)
            if (releaseScrollGuard === release) {
                releaseScrollGuard = () => {}
                finishScrollGuard = () => {}
            }
        }
        // Keep guarding through asynchronous layout and focus restoration.
        // A short stable-layout window avoids releasing at the first rendered system.
        const tick = () => {
            if (!active) return
            restore()
            const height = dialog.scrollHeight
            settledFrames = rendered && height === previousHeight ? settledFrames + 1 : 0
            previousHeight = height
            if (settledFrames >= 12) release()
            else frame = requestAnimationFrame(tick)
        }
        for (const event of events) dialog.addEventListener(event, release, { capture: true, passive: true })
        releaseScrollGuard = release
        finishScrollGuard = () => { rendered = true; settledFrames = 0; restore() }
        frame = requestAnimationFrame(tick)
    }
    return {
        guitarProHasHighlight: false,
        guitarProFragmentPreview: false,
        guitarProOpen: false,
        guitarProLoading: false,
        guitarProReady: false,
        guitarProPlaying: false,
        guitarProError: '',
        guitarProTitle: '',
        guitarProTracks: [],
        guitarProTrack: 0,
        guitarProMeasureCount: 0,
        guitarProMeasures: '',
        guitarProInsertRests: false,
        dismissGuitarProPreview() {
            const wasOpen = this.guitarProOpen
            generation++
            const request = generation
            this.guitarProFragmentPreview = false
            nativeHighlight = null
            this.guitarProHasHighlight = false
            releaseScrollGuard()
            playWhenReady = false
            restoreFullWhenReady = false
            if (api) { api.stop(); api.destroy(); api = null }
            score = null
            previewScore = null
            previewKey = null
            this.guitarProOpen = false
            this.guitarProLoading = false
            this.guitarProReady = false
            this.guitarProPlaying = false
            this.guitarProTracks = []
            this.guitarProMeasureCount = 0
            this.guitarProMeasures = ''
            this.guitarProInsertRests = false
            this.guitarProError = ''
            if (wasOpen && this.$refs?.tabEditorDialog) {
                this.$nextTick(() => {
                    if (request === generation && !this.guitarProOpen) {
                        this.$refs.tabEditorDialog.scrollTop = editorScrollTop
                    }
                })
            }
        },
        async importGuitarPro(event) {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            this.dismissGuitarProPreview()
            editorScrollTop = this.$refs.tabEditorDialog.scrollTop
            this.dismissPrototypeMusicXml()
            this.stopPrototypePlayback()
            const request = generation
            this.guitarProOpen = true
            this.guitarProLoading = true
            try {
                validateGuitarProFile(file)
                const url = window.location.origin + '/alphatab/alphaTab.mjs'
                alphaTab = await import(/* @vite-ignore */ url)
                const bytes = new Uint8Array(await file.arrayBuffer())
                if (request !== generation) return
                fixAlphaTabMidiInfoGetter(alphaTab)
                score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes)
                this.guitarProTracks = guitarProTracks(score)
                if (!this.guitarProTracks.length) throw new Error('No tracks found.')
                this.guitarProTitle = score.title || file.name
                this.guitarProTrack = 0
                this.guitarProMeasureCount = score.masterBars.length
                this.guitarProMeasures = ''
                this.guitarProInsertRests = false
                await this.$nextTick()
                if (request !== generation) return
                this.$refs.guitarProScroll.scrollTop = 0
                guardRenderScroll(this.$refs.guitarProScroll)
                api = new alphaTab.AlphaTabApi(this.$refs.guitarProPreview, {
                    core: { fontDirectory: '/font/' },
                    player: {
                        playerMode: alphaTab.PlayerMode.EnabledSynthesizer,
                        soundFont: '/soundfont/sonivox.sf2',
                        scrollMode: alphaTab.ScrollMode.Off,
                        scrollElement: this.$refs.guitarProScroll,
                    },
                })
                installMidiReloadListener(api)
                api.playbackRangeHighlightChanged?.on(event => {
                    if (request !== generation) return
                    nativeHighlight = event?.startBeat && event?.endBeat ? event : null
                    this.guitarProHasHighlight = Boolean(nativeHighlight)
                })
                api.playbackRangeChanged?.on(args => {
                    if (request !== generation) return
                    if (!args?.playbackRange) nativeHighlight = null
                    this.guitarProHasHighlight = Boolean(args?.playbackRange || nativeHighlight)
                })
                api.playerStateChanged.on(event => {
                    if (request !== generation) return
                    this.guitarProPlaying = event.state === alphaTab.synth.PlayerState.Playing
                })
                api.playerFinished.on(() => {
                    if (request !== generation) return
                    this.guitarProPlaying = false
                })
                api.playerReady.on(() => {
                    if (request !== generation) return
                    this.guitarProReady = true
                    if (restoreFullWhenReady) {
                        restoreFullWhenReady = false
                        if (!this.guitarProMeasures.trim()) {
                            this.applyGuitarProSelection()
                            if (!this.guitarProReady) return
                        }
                    }
                    if (playWhenReady) {
                        playWhenReady = false
                        this.playGuitarProPreview()
                    }
                })
                api.postRenderFinished.on(() => {
                    if (request !== generation) return
                    finishScrollGuard()
                })
                api.error.on(error => {
                    if (request !== generation) return
                    releaseScrollGuard()
                    playWhenReady = false
                    this.guitarProPlaying = false
                    this.guitarProReady = false
                    this.guitarProError = error?.message || 'Unable to render Guitar Pro score.'
                })
                previewScore = score
                previewKey = '0:full'
                previewGuitarProTrack(api, score, 0)
            } catch (error) {
                if (request === generation) {
                    releaseScrollGuard()
                    this.guitarProError = error?.message || 'Unable to open Guitar Pro file.'
                    this.guitarProReady = false
                }
            } finally {
                if (request === generation) this.guitarProLoading = false
            }
        },
        selectGuitarProTrack(value) {
            if (!api || !score) return
            nativeHighlight = null
            this.guitarProHasHighlight = false
            this.guitarProFragmentPreview = false
            this.guitarProTrack = Number(value)
            this.applyGuitarProSelection()
        },
        updateGuitarProMeasures(value) {
            this.guitarProMeasures = value
            restoreFullWhenReady = false
            if (value.trim()) return
            this.guitarProInsertRests = false
            playWhenReady = false
            if (!api || !score) return
            if (!this.guitarProReady) {
                restoreFullWhenReady = true
                return
            }
            this.applyGuitarProSelection()
        },
        toggleGuitarProRests(checked) {
            this.guitarProInsertRests = checked
            playWhenReady = false
            this.applyGuitarProSelection()
        },
        previewGuitarProSelection() {
            if (!api || !score || !this.guitarProReady) return false
            try {
                // The existing button returns to the full score after fragment preview.
                if (this.guitarProFragmentPreview) return this.applyGuitarProSelection()
                const fragment = !this.guitarProMeasures.trim() && previewScore === score
                    ? resolveGuitarProFragment(api, score.tracks[this.guitarProTrack], this.guitarProTrack, nativeHighlight)
                    : null
                return this.applyGuitarProSelection(fragment)
            } catch (error) {
                this.guitarProError = error.message
                return false
            }
        },
        applyGuitarProSelection(fragment = null) {
            if (!api || !score || !this.guitarProReady) return false
            try {
                const measures = fragment ? fragmentMeasures(fragment) : parseGuitarProMeasures(this.guitarProMeasures, this.guitarProMeasureCount)
                const key = this.guitarProTrack + ':' + (fragment ? 'fragment:' + JSON.stringify(fragment) : measures ? measures.join(',') + ':' + this.guitarProInsertRests : 'full')
                if (key === previewKey) {
                    this.guitarProError = ''
                    return true
                }
                const next = measures ? buildGuitarProSelection(alphaTab, score, this.guitarProTrack, measures, fragment ? false : this.guitarProInsertRests, api.settings, fragment) : score
                // Capture the viewport before stop/range clearing can move the cursor.
                guardRenderScroll(this.$refs.guitarProScroll)
                api.stop()
                this.guitarProPlaying = false
                api.playbackRange = null
                api.clearPlaybackRangeHighlight()
                nativeHighlight = null
                this.guitarProHasHighlight = false
                this.guitarProReady = false
                // Already stopped above; do not stop a second time before rendering.
                api.renderScore(next, [measures ? 0 : this.guitarProTrack])
                previewScore = next
                previewKey = key
                this.guitarProFragmentPreview = Boolean(fragment)
                this.guitarProError = ''
                return true
            } catch (error) {
                releaseScrollGuard()
                this.guitarProError = error.message
                return false
            }
        },
        importGuitarProForPlayback() {
            if (!this.guitarProReady || !score || !api) return
            try {
                let measures = parseGuitarProMeasures(this.guitarProMeasures, this.guitarProMeasureCount)
                // Reuse the exact rendered fragment, even after AlphaTab clears its native range.
                const previewedFragment = !measures && this.guitarProFragmentPreview && previewScore !== score
                const fragment = !measures && previewScore === score
                    ? resolveGuitarProFragment(api, score.tracks[this.guitarProTrack], this.guitarProTrack, nativeHighlight)
                    : null
                if (fragment) measures = fragmentMeasures(fragment)
                // Full tracks retain the original repeat map; explicit selections
                // already have a single track and a linear measure sequence.
                const converter = alphaTab.model.JsonConverter
                const native = previewedFragment ? previewScore : measures
                    ? buildGuitarProSelection(alphaTab, score, this.guitarProTrack, measures, this.guitarProInsertRests, api.settings, fragment)
                    : score
                const data = JSON.parse(converter.scoreToJson(native))
                if (!measures && !previewedFragment) {
                    const tracksKey = Object.keys(data).find(k => k.toLowerCase() === 'tracks')
                    data[tracksKey] = [data[tracksKey][this.guitarProTrack]]
                }
                const source = JSON.stringify(data)
                if (source.length > 2_000_000) throw new Error('Selection is too large to save. Choose fewer measures.')
                const restored = converter.jsonToScore(source, api.settings)
                const first = restored.masterBars[0]
                const bpm = first?.tempoAutomations?.find(a => a.ratioPosition === 0)?.value ?? restored.tempo
                const title = this.guitarProTitle
                this.stopPrototypePlayback()
                this.dismissGuitarProPreview()
                this.tabFullMusicXml = null
                this.tabFullGuitarPro = source
                this.tabDraft = { ...this.tabDraft, beats: [], breaks: [] }
                this.tabUndoHistory = []
                this.tabRedoHistory = []
                this.tabSelectedIndices = []
                this.tabSelectedIndex = 0
                this.tabInsertAtBar = false
                this.stepForm.name = title.slice(0, 255)
                this.stepForm.bpm = Math.max(30, Math.min(400, Math.round(Number(bpm) || 100)))
                if (first?.timeSignatureNumerator >= 1 && first.timeSignatureNumerator <= 16) this.stepForm.time_signature_numerator = first.timeSignatureNumerator
                if ([2, 4, 8, 16].includes(first?.timeSignatureDenominator)) this.stepForm.time_signature_denominator = first.timeSignatureDenominator
                this.prototypeMessageType = 'success'
                this.prototypeMessage = 'Guitar Pro score imported for playback only. Save to keep it in your routine.'
                this.$nextTick(() => this.renderPrototypeFullScore())
            } catch (error) {
                this.guitarProError = error?.message || 'Unable to prepare Guitar Pro selection.'
            }
        },
        playGuitarProPreview() {
            if (!api || !score || !this.guitarProReady) return
            // Keep the native range or the already-rendered fragment intact.
            const nativeRange = !this.guitarProMeasures.trim() && previewScore === score && api.playbackRange
            if (!nativeRange && (!this.guitarProFragmentPreview || this.guitarProMeasures.trim()) && !this.applyGuitarProSelection()) return
            if (!this.guitarProReady) {
                playWhenReady = true
                return
            }
            const track = previewScore === score ? this.guitarProTrack : 0
            releaseScrollGuard()
            api.changeTrackMute(previewScore.tracks, true)
            api.changeTrackMute([previewScore.tracks[track]], false)
            api.play()
        },
        toggleGuitarProPreview() {
            if (this.guitarProPlaying || playWhenReady) this.stopGuitarProPreview()
            else this.playGuitarProPreview()
        },
        stopGuitarProPreview() {
            playWhenReady = false
            api?.stop()
            this.guitarProPlaying = false
        },
    }
}
