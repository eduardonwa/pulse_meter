import test from 'node:test'
import assert from 'node:assert/strict'
import { numberPicker } from '../../resources/js/metronome/number-picker.js'

function setup(feedback = true) {
    let value = 100
    let ticks = 0
    let disabled = false
    const scroller = { clientHeight: 132, scrollHeight: 440, scrollTop: 44 }
    const picker = numberPicker({
        options: [99, 100, 101, 102],
        getValue: () => value,
        setValue: next => { value = next },
        disabled: () => disabled,
        feedback,
        onFeedback: () => { ticks++ },
    })
    picker.$refs = { scroller }
    picker.hasSyncedInitialValue = true
    picker.feedbackIndex = 1
    picker.scrollToIndex = index => { picker.feedbackIndex = index }
    return { picker, scroller, ticks: () => ticks, value: () => value, disable: () => { disabled = true } }
}

test('BPM feedback follows distinct scroll values without repeating on commit', () => {
    const s = setup()
    s.picker.updateWindowFromScroll()
    s.scroller.scrollTop = 88
    s.picker.updateWindowFromScroll()
    s.picker.updateWindowFromScroll()
    assert.equal(s.ticks(), 1)
    s.picker.syncFromScroll()
    assert.equal(s.value(), 101)
    assert.equal(s.ticks(), 1)
})

test('buttons and selection give feedback only for changed values', () => {
    const s = setup()
    s.picker.next()
    s.picker.select(101)
    s.picker.next()
    s.picker.next()
    assert.equal(s.ticks(), 2)
    s.disable()
    s.picker.previous()
    assert.equal(s.ticks(), 2)
})

test('programmatic scroll, initial rendering and other pickers stay silent', () => {
    const s = setup()
    s.scroller.scrollTop = 88
    s.picker.isSyncingScroll = true
    s.picker.updateWindowFromScroll()
    s.picker.isSyncingScroll = false
    s.picker.hasSyncedInitialValue = false
    s.picker.updateWindowFromScroll()
    assert.equal(s.ticks(), 0)
    const other = setup(false)
    other.picker.next()
    assert.equal(other.ticks(), 0)
})
