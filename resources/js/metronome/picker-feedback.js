// A short, quiet UI tick that can reuse the metronome's audio context.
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
    if (typeof window === 'undefined') return
    const now = performance.now()
    if (now - lastTick < 35) return
    lastTick = now

    try {
        if (isTouchDevice()) navigator.vibrate?.(8)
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
        oscillator.frequency.setValueAtTime(1900, start)
        oscillator.frequency.exponentialRampToValueAtTime(1400, start + 0.009)
        gain.gain.setValueAtTime(0.0001, start)
        gain.gain.exponentialRampToValueAtTime(0.085, start + 0.0015)
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.019)
        oscillator.connect(gain)
        gain.connect(context.destination)
        oscillator.onended = () => { oscillator.disconnect(); gain.disconnect() }
        oscillator.start(start)
        oscillator.stop(start + 0.022)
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
