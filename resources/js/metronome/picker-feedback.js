// A short, quiet UI tick, independent of the metronome's audio engine.
let context

export function usePickerAudioContext(audioContext) {
    if (audioContext && context !== audioContext) {
        context = audioContext
    }
}
let lastTick = -Infinity
let pendingTick = false

function isTouchDevice() {
    return typeof window !== 'undefined' &&
        (navigator.maxTouchPoints > 0 || window.matchMedia?.('(any-pointer: coarse)').matches === true)
}

export function unlockPickerAudio() {
    if (typeof window === 'undefined') return
    try {
        const Audio = window.AudioContext || window.webkitAudioContext
        if (!Audio) return
        context ??= new Audio()
        if (context.state === 'suspended' || context.state === 'interrupted') {
            context.resume().then(() => {
                if (pendingTick) {
                    pendingTick = false
                    playTick()
                }
            }).catch(() => {})
        }
    } catch {
        // Feedback is optional; never interrupt picker interaction.
    }
}

export function pickerFeedback() {
    if (!isTouchDevice()) return
    const now = performance.now()
    if (now - lastTick < 35) return
    lastTick = now

    try {
        navigator.vibrate?.(8)
    } catch {
        // Vibration is not supported on every browser.
    }

    if (context?.state !== 'running') {
        pendingTick = true
        unlockPickerAudio()
        return
    }
    pendingTick = false
    playTick()
}

function playTick() {
    if (context?.state !== 'running') return
    try {
        const start = context.currentTime
        const oscillator = context.createOscillator()
        const gain = context.createGain()
        oscillator.type = 'sine'
        oscillator.frequency.setValueAtTime(1400, start)
        oscillator.frequency.exponentialRampToValueAtTime(650, start + 0.014)
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(0.18, start + 0.002)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.032)
        oscillator.connect(gain)
        gain.connect(context.destination)
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
        oscillator.start(start)
        oscillator.stop(start + 0.034)
    } catch {
        // Audio feedback must not affect the selected value.
    }
}

// Unlock during a trusted gesture anywhere in the app, including before a wheel scroll.
if (typeof document !== 'undefined') {
    for (const type of ['touchend', 'pointerup', 'click']) {
        document.addEventListener(type, unlockPickerAudio, { capture: true, passive: true })
    }
}
