import { parseGuitarProMeasures, buildGuitarProSelection, fragmentFromHighlight, fragmentMeasures } from './guitar-pro-selection.js'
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
    let highlighted = null
    let fragment = null
    let ignoreHighlight = false

    // Keep the dialog at its pre-render position while the score grows.
    // Release immediately on deliberate navigation, so loading never traps scrolling.
    function guardRenderScroll(dialog) {
        releaseScrollGuard()
        if (!dialog) return
        const top = dialog.scrollTop
        const restore = () => { if (dialog.scrollTop !== top) dialog.scrollTop = top }
        const observer = new ResizeObserver(restore)
        const host = dialog.querySelector('.tab-editor__guitar-pro-preview')
        if (host) observer.observe(host)
        dialog.addEventListener('scroll', restore, { passive: true })
        const events = ['wheel', 'touchstart', 'pointerdown', 'keydown']
        const release = () => {
            observer.disconnect()
            dialog.removeEventListener('scroll', restore)
            for (const event of events) dialog.removeEventListener(event, release, true)
            if (releaseScrollGuard === release) releaseScrollGuard = () => {}
        }
        for (const event of events) dialog.addEventListener(event, release, { capture: true, passive: true })
        releaseScrollGuard = release
    }
    return {
        guitarProHighlightedLabel: '',
        guitarProFragmentLabel: '',
        clearGuitarProFragment() {
            highlighted = null
            fragment = null
            this.guitarProHighlightedLabel = ''
            this.guitarProFragmentLabel = ''
        },
        previewGuitarProFragment() {
            if (!highlighted || !this.guitarProReady || previewScore !== score) return
            const old = fragment
            const label = this.guitarProHighlightedLabel
            fragment = highlighted
            if (!this.applyGuitarProSelection()) {
                fragment = old
                return
            }
            this.guitarProFragmentLabel = label || ('Measures ' + fragment.start.measure + '–' + fragment.end.measure)
            this.guitarProMeasures = fragmentMeasures(fragment).join(',')
            this.guitarProInsertRests = false
            highlighted = null
            this.guitarProHighlightedLabel = ''
        },
        guitarProOpen: false,
        guitarProLoading: false,
        guitarProReady: false,
        guitarProError: '',
        guitarProTitle: '',
        guitarProTracks: [],
        guitarProTrack: 0,
        guitarProMeasureCount: 0,
        guitarProMeasures: '',
        guitarProInsertRests: false,
        dismissGuitarProPreview() {
            generation++
            this.clearGuitarProFragment()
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
            this.guitarProTracks = []
            this.guitarProMeasureCount = 0
            this.guitarProMeasures = ''
            this.guitarProInsertRests = false
            this.guitarProError = ''
        },
        async importGuitarPro(event) {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            this.dismissGuitarProPreview()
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
                guardRenderScroll(this.$refs.tabEditorDialog)
                api = new alphaTab.AlphaTabApi(this.$refs.guitarProPreview, {
                    core: { fontDirectory: '/font/' },
                    player: {
                        playerMode: alphaTab.PlayerMode.EnabledSynthesizer,
                        soundFont: '/soundfont/sonivox.sf2',
                        scrollMode: alphaTab.ScrollMode.Off,
                        scrollElement: this.$refs.tabEditorDialog,
                    },
                })
                installMidiReloadListener(api)
                api.playbackRangeHighlightChanged?.on(event => {
                    if (request !== generation || ignoreHighlight || previewScore !== score) return
                    highlighted = fragmentFromHighlight(score.tracks[this.guitarProTrack], event)
                    this.guitarProHighlightedLabel = highlighted ? 'Measure ' + highlighted.start.measure + ':' + (highlighted.start.beat + 1) + ' – ' + highlighted.end.measure + ':' + (highlighted.end.beat + 1) : event?.startBeat && event?.endBeat ? 'Unsupported fragment' : ''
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
                    // Allow the browser to finish layout before removing the guard.
                    const release = releaseScrollGuard
                    requestAnimationFrame(() => requestAnimationFrame(() => release()))
                })
                api.error.on(error => {
                    if (request !== generation) return
                    releaseScrollGuard()
                    playWhenReady = false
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
            if (fragment) this.guitarProMeasures = ''
            this.clearGuitarProFragment()
            this.guitarProTrack = Number(value)
            this.applyGuitarProSelection()
        },
        updateGuitarProMeasures(value) {
            this.clearGuitarProFragment()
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
            this.clearGuitarProFragment()
            this.guitarProInsertRests = checked
            playWhenReady = false
            this.applyGuitarProSelection()
        },
        applyGuitarProSelection() {
            if (!api || !score || !this.guitarProReady) return false
            try {
                const measures = fragment ? fragmentMeasures(fragment) : parseGuitarProMeasures(this.guitarProMeasures, this.guitarProMeasureCount)
                const key = this.guitarProTrack + ':' + (measures ? measures.join(',') + ':' + this.guitarProInsertRests + ':' + JSON.stringify(fragment) : 'full')
                if (key === previewKey) {
                    this.guitarProError = ''
                    return true
                }
                const next = measures ? buildGuitarProSelection(alphaTab, score, this.guitarProTrack, measures, fragment ? false : this.guitarProInsertRests, api.settings, fragment) : score
                ignoreHighlight = true
                api.stop()
                api.playbackRange = null
                api.clearPlaybackRangeHighlight()
                ignoreHighlight = false
                highlighted = null
                this.guitarProHighlightedLabel = ''
                guardRenderScroll(this.$refs.tabEditorDialog)
                this.guitarProReady = false
                previewScore = next
                previewGuitarProTrack(api, next, measures ? 0 : this.guitarProTrack)
                previewKey = key
                this.guitarProError = ''
                return true
            } catch (error) {
                ignoreHighlight = false
                releaseScrollGuard()
                this.guitarProError = error.message
                return false
            }
        },
        importGuitarProForPlayback() {
            if (!this.guitarProReady || !score || !api) return
            try {
                if (previewScore === score && this.guitarProHighlightedLabel && !highlighted) {
                    throw new Error('This highlighted fragment is not supported. Select a range in the first voice or clear the selection.')
                }
                const activeFragment = previewScore === score && highlighted ? highlighted : fragment
                const measures = activeFragment ? fragmentMeasures(activeFragment) : parseGuitarProMeasures(this.guitarProMeasures, this.guitarProMeasureCount)
                // Full tracks retain the original repeat map; explicit selections
                // already have a single track and a linear measure sequence.
                const converter = alphaTab.model.JsonConverter
                const native = measures
                    ? buildGuitarProSelection(alphaTab, score, this.guitarProTrack, measures, activeFragment ? false : this.guitarProInsertRests, api.settings, activeFragment)
                    : score
                const data = JSON.parse(converter.scoreToJson(native))
                if (!measures) {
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
                this.renderPrototypeFullScore()
            } catch (error) {
                this.guitarProError = error?.message || 'Unable to prepare Guitar Pro selection.'
            }
        },
        playGuitarProPreview() {
            if (!api || !score || !this.guitarProReady) return
            if (!this.applyGuitarProSelection()) return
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
        stopGuitarProPreview() { playWhenReady = false; api?.stop() },
    }
}
