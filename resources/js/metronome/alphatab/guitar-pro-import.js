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

export function guitarProRange(count, mode, from, to) {
    if (!Number.isInteger(count) || count < 1) throw new Error('No measures found.')
    if (mode === 'full') return { start: 1, end: count }
    const start = Number(from), end = Number(to)
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < 1 || end > count || start > end) {
        throw new Error('Choose a valid measure range.')
    }
    return { start, end }
}

export function applyGuitarProRange(api, score, track, range) {
    const bars = score.tracks[track]?.staves[0]?.bars
    const first = bars?.[range.start - 1]?.voices[0]?.beats[0]
    const last = bars?.[range.end - 1]?.voices[0]?.beats.at(-1)
    if (!first || !last) throw new Error('The selected measures have no playable beats.')
    api.stop()
    api.settings.display.startBar = range.start
    api.settings.display.barCount = range.end - range.start + 1
    api.updateSettings()
    api.render()
    api.highlightPlaybackRange(first, last)
    api.applyPlaybackRangeFromHighlight()
}

export function guitarProPreviewMethods() {
    // Keep native model and API outside Alpine's reactive proxy.
    let score = null
    let api = null
    let generation = 0
    return {
        guitarProOpen: false,
        guitarProLoading: false,
        guitarProReady: false,
        guitarProError: '',
        guitarProTitle: '',
        guitarProTracks: [],
        guitarProTrack: 0,
        guitarProMeasureCount: 0,
        guitarProRangeMode: 'full',
        guitarProFrom: 1,
        guitarProTo: 1,
        guitarProAppliedRange: null,
        dismissGuitarProPreview() {
            generation++
            if (api) { api.stop(); api.destroy(); api = null }
            score = null
            this.guitarProOpen = false
            this.guitarProLoading = false
            this.guitarProReady = false
            this.guitarProTracks = []
            this.guitarProMeasureCount = 0
            this.guitarProAppliedRange = null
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
                const alphaTab = await import(/* @vite-ignore */ url)
                const bytes = new Uint8Array(await file.arrayBuffer())
                if (request !== generation) return
                fixAlphaTabMidiInfoGetter(alphaTab)
                score = alphaTab.importer.ScoreLoader.loadScoreFromBytes(bytes)
                this.guitarProTracks = guitarProTracks(score)
                if (!this.guitarProTracks.length) throw new Error('No tracks found.')
                this.guitarProTitle = score.title || file.name
                this.guitarProTrack = 0
                this.guitarProMeasureCount = score.masterBars.length
                this.guitarProRangeMode = 'full'
                this.guitarProFrom = 1
                this.guitarProTo = this.guitarProMeasureCount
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
                    if (request === generation) this.guitarProReady = true
                })
                api.error.on(error => {
                    if (request !== generation) return
                    this.guitarProReady = false
                    this.guitarProError = error?.message || 'Unable to render Guitar Pro score.'
                })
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
            const index = Number(value)
            api.settings.display.startBar = 1
            api.settings.display.barCount = -1
            api.updateSettings()
            api.playbackRange = null
            this.guitarProAppliedRange = null
            previewGuitarProTrack(api, score, index)
            this.guitarProTrack = index
        },
        applyGuitarProSelection() {
            if (!api || !score || !this.guitarProReady) return
            try {
                const range = guitarProRange(this.guitarProMeasureCount, this.guitarProRangeMode, this.guitarProFrom, this.guitarProTo)
                if (this.guitarProRangeMode === 'full') {
                    api.stop()
                    api.playbackRange = null
                    api.clearPlaybackRangeHighlight()
                    api.settings.display.startBar = 1
                    api.settings.display.barCount = -1
                    api.updateSettings()
                    api.render()
                } else {
                    applyGuitarProRange(api, score, this.guitarProTrack, range)
                }
                this.guitarProAppliedRange = range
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
            api.changeTrackMute(score.tracks, true)
            api.changeTrackMute([score.tracks[this.guitarProTrack]], false)
            api.play()
        },
        stopGuitarProPreview() { api?.stop() },
    }
}
