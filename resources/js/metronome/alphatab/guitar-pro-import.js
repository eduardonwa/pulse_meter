import { parseGuitarProMeasures, buildGuitarProSelection } from './guitar-pro-selection.js'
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
    return {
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
                api = new alphaTab.AlphaTabApi(this.$refs.guitarProPreview, {
                    core: { fontDirectory: '/font/' },
                    player: {
                        playerMode: alphaTab.PlayerMode.EnabledSynthesizer,
                        soundFont: '/soundfont/sonivox.sf2',
                        scrollMode: alphaTab.ScrollMode.Off,
                    },
                })
                installMidiReloadListener(api)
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
                api.error.on(error => {
                    if (request !== generation) return
                    playWhenReady = false
                    this.guitarProReady = false
                    this.guitarProError = error?.message || 'Unable to render Guitar Pro score.'
                })
                previewScore = score
                previewKey = '0:full'
                previewGuitarProTrack(api, score, 0)
            } catch (error) {
                if (request === generation) {
                    this.guitarProError = error?.message || 'Unable to open Guitar Pro file.'
                    this.guitarProReady = false
                }
            } finally {
                if (request === generation) this.guitarProLoading = false
            }
        },
        selectGuitarProTrack(value) {
            if (!api || !score) return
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
        applyGuitarProSelection() {
            if (!api || !score || !this.guitarProReady) return false
            try {
                const measures = parseGuitarProMeasures(this.guitarProMeasures, this.guitarProMeasureCount)
                const key = this.guitarProTrack + ':' + (measures ? measures.join(',') + ':' + this.guitarProInsertRests : 'full')
                if (key === previewKey) {
                    this.guitarProError = ''
                    return true
                }
                const next = measures ? buildGuitarProSelection(alphaTab, score, this.guitarProTrack, measures, this.guitarProInsertRests, api.settings) : score
                api.stop()
                api.playbackRange = null
                api.clearPlaybackRangeHighlight()
                this.guitarProReady = false
                previewGuitarProTrack(api, next, measures ? 0 : this.guitarProTrack)
                previewScore = next
                previewKey = key
                this.guitarProError = ''
                return true
            } catch (error) {
                this.guitarProError = error.message
                return false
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
            api.changeTrackMute(previewScore.tracks, true)
            api.changeTrackMute([previewScore.tracks[track]], false)
            api.play()
        },
        stopGuitarProPreview() { playWhenReady = false; api?.stop() },
    }
}
