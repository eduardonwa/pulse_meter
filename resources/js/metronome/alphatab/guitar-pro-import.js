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
        dismissGuitarProPreview() {
            generation++
            if (api) { api.stop(); api.destroy(); api = null }
            score = null
            this.guitarProOpen = false
            this.guitarProLoading = false
            this.guitarProReady = false
            this.guitarProTracks = []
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
            previewGuitarProTrack(api, score, index)
            this.guitarProTrack = index
        },
        playGuitarProPreview() {
            if (!api || !score || !this.guitarProReady) return
            api.changeTrackMute(score.tracks, true)
            api.changeTrackMute([score.tracks[this.guitarProTrack]], false)
            api.play()
        },
        stopGuitarProPreview() { api?.stop() },
    }
}
