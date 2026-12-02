import { parseGuitarProMeasures, buildGuitarProSelection, normalizeGuitarProFragment, fragmentContains, guitarProFragmentMeasures, validateGuitarProFragment } from './guitar-pro-selection.js'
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
    let fragment = null
    let releasePointer = () => {}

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
    function installFragmentPointer(host, state) {
        let anchor = null
        const clear = () => host.querySelectorAll('[data-gp-fragment-mark]').forEach(mark => mark.remove())
        const hit = event => {
            if (previewScore !== score || !state.guitarProReady || !api?.boundsLookup) return null
            const surface = host.querySelector('.at-surface')
            if (!surface) return null
            const rect = surface.getBoundingClientRect()
            const beat = api.boundsLookup.getBeatAtPos(event.clientX - rect.left, event.clientY - rect.top)
            if (!beat) return null
            const bar = beat.voice?.bar
            const staff = score.tracks[state.guitarProTrack]?.staves?.[0]
            if (!bar || staff?.bars[bar.index]?.voices[0] !== beat.voice) return null
            return { measure: bar.index + 1, beat: beat.index }
        }
        const highlight = () => {
            clear()
            if (!fragment || previewScore !== score || !api?.boundsLookup) return
            const surface = host.querySelector('.at-surface')
            if (!surface) return
            const origin = surface.getBoundingClientRect(), container = host.getBoundingClientRect()
            for (const measure of guitarProFragmentMeasures(fragment)) {
                const beats = score.tracks[state.guitarProTrack].staves[0].bars[measure - 1].voices[0].beats
                for (const beat of beats) {
                    if (!fragmentContains(fragment, { measure, beat: beat.index })) continue
                    const bounds = api.boundsLookup.findBeat(beat)?.realBounds
                    if (!bounds) continue
                    const mark = document.createElement('div')
                    mark.dataset.gpFragmentMark = ''
                    mark.setAttribute('aria-hidden', 'true')
                    Object.assign(mark.style, { position: 'absolute', pointerEvents: 'none', zIndex: '2',
                        background: 'rgba(59,130,246,.20)', border: '1px solid rgba(59,130,246,.55)',
                        left: (origin.left - container.left - host.clientLeft + host.scrollLeft + bounds.x) + 'px',
                        top: (origin.top - container.top - host.clientTop + host.scrollTop + bounds.y) + 'px',
                        width: bounds.w + 'px', height: bounds.h + 'px' })
                    host.appendChild(mark)
                }
            }
        }
        const select = position => {
            const next = normalizeGuitarProFragment(anchor, position)
            try {
                validateGuitarProFragment(score.tracks[state.guitarProTrack], next)
                fragment = next
                state.guitarProFragmentLabel = 'Measures ' + next.start.measure + ':' + (next.start.beat + 1) + ' – ' + next.end.measure + ':' + (next.end.beat + 1)
                state.guitarProMeasures = guitarProFragmentMeasures(next).join(',')
                state.guitarProInsertRests = false
                state.guitarProError = ''
                highlight()
            } catch (error) { state.guitarProError = error.message }
        }
        const down = event => {
            if (!state.guitarProFragmentMode || event.button !== 0 || (event.pointerType && event.pointerType !== 'mouse')) return
            const position = hit(event)
            if (!position) {
                state.guitarProError = 'No rhythmic position found. Click directly on a note or rest in the original score.'
                return
            }
            api.stop()
            anchor = position
            host.setPointerCapture?.(event.pointerId)
            event.preventDefault()
            event.stopPropagation()
            select(position)
        }
        const move = event => {
            if (!anchor) return
            const position = hit(event)
            if (position) select(position)
            event.preventDefault()
            event.stopPropagation()
        }
        const up = event => {
            if (!anchor) return
            if (event.type === 'pointerup') move(event)
            anchor = null
            if (host.hasPointerCapture?.(event.pointerId)) host.releasePointerCapture(event.pointerId)
        }
        host.addEventListener('pointerdown', down, true)
        host.addEventListener('pointermove', move, true)
        host.addEventListener('pointerup', up, true)
        host.addEventListener('pointercancel', up, true)
        host.addEventListener('lostpointercapture', up, true)
        api.postRenderFinished.on(highlight)
        releasePointer = () => {
            clear()
            host.removeEventListener('pointerdown', down, true)
            host.removeEventListener('pointermove', move, true)
            host.removeEventListener('pointerup', up, true)
            host.removeEventListener('pointercancel', up, true)
            host.removeEventListener('lostpointercapture', up, true)
        }
    }
    return {
        guitarProFragmentMode: false,
        guitarProFragmentLabel: '',
        clearGuitarProFragment() {
            fragment = null
            this.guitarProFragmentLabel = ''
            this.$refs.guitarProPreview?.querySelectorAll('[data-gp-fragment-mark]').forEach(mark => mark.remove())
        },
        startGuitarProFragment() {
            this.clearGuitarProFragment()
            this.guitarProFragmentMode = true
            this.updateGuitarProMeasures('')
            this.guitarProError = ''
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
            releasePointer()
            releasePointer = () => {}
            this.clearGuitarProFragment()
            this.guitarProFragmentMode = false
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
                    core: { fontDirectory: '/font/', includeNoteBounds: true, enableLazyLoading: false },
                    player: {
                        playerMode: alphaTab.PlayerMode.EnabledSynthesizer,
                        enableUserInteraction: false,
                        soundFont: '/soundfont/sonivox.sf2',
                        scrollMode: alphaTab.ScrollMode.Off,
                        scrollElement: this.$refs.tabEditorDialog,
                    },
                })
                installMidiReloadListener(api)
                installFragmentPointer(this.$refs.guitarProPreview, this)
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
            this.clearGuitarProFragment()
            this.guitarProFragmentMode = false
            this.guitarProTrack = Number(value)
            this.applyGuitarProSelection()
        },
        updateGuitarProMeasures(value) {
            this.clearGuitarProFragment()
            if (value.trim()) this.guitarProFragmentMode = false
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
            this.guitarProFragmentMode = false
            this.guitarProInsertRests = checked
            playWhenReady = false
            this.applyGuitarProSelection()
        },
        applyGuitarProSelection() {
            if (!api || !score || !this.guitarProReady) return false
            try {
                const measures = fragment ? guitarProFragmentMeasures(fragment) : parseGuitarProMeasures(this.guitarProMeasures, this.guitarProMeasureCount)
                const key = this.guitarProTrack + ':' + (measures ? measures.join(',') + ':' + this.guitarProInsertRests + ':' + JSON.stringify(fragment) : 'full')
                if (key === previewKey) {
                    this.guitarProError = ''
                    return true
                }
                const next = measures ? buildGuitarProSelection(alphaTab, score, this.guitarProTrack, measures, this.guitarProInsertRests, api.settings, fragment) : score
                api.stop()
                api.playbackRange = null
                api.clearPlaybackRangeHighlight()
                guardRenderScroll(this.$refs.tabEditorDialog)
                this.guitarProReady = false
                previewScore = next
                previewGuitarProTrack(api, next, measures ? 0 : this.guitarProTrack)
                previewKey = key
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
                const measures = fragment ? guitarProFragmentMeasures(fragment) : parseGuitarProMeasures(this.guitarProMeasures, this.guitarProMeasureCount)
                // Full tracks retain the original repeat map; explicit selections
                // already have a single track and a linear measure sequence.
                const converter = alphaTab.model.JsonConverter
                const native = measures
                    ? buildGuitarProSelection(alphaTab, score, this.guitarProTrack, measures, this.guitarProInsertRests, api.settings, fragment)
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
