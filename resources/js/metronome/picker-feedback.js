// A short, quiet UI tick, independent of the metronome's audio engine.
let context
let lastTick = -Infinity

function isTouchDevice() {
    return typeof window !== 'undefined' &&
        window.matchMedia?.('(any-pointer: coarse)').matches === true
}

export function unlockPickerAudio() {
    if (!isTouchDevice()) return
    try {
        const Audio = window.AudioContext || window.webkitAudioContext
        if (!Audio) return
        context ??= new Audio()
        if (context.state === 'suspended' || context.state === 'interrupted') {
            context.resume().catch(() => {})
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

    if (context?.state !== 'running') return
    try {
        const start = context.currentTime
        const oscillator = context.createOscillator()
        const gain = context.createGain()
        oscillator.type = 'sine'
        oscillator.frequency.setValueAtTime(1400, start)
        oscillator.frequency.exponentialRampToValueAtTime(650, start + 0.014)
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(0.045, start + 0.002)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.022)
        oscillator.connect(gain)
        gain.connect(context.destination)
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
        oscillator.start(start)
        oscillator.stop(start + 0.024)
    } catch {
        // Audio feedback must not affect the selected value.
    }
}
