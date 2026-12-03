@props([
    'options' => '[]',
    'model',
    'format' => '(value) => value',
    'disabled' => 'false',
    'afterChange' => null,
    'controls' => false,
    'controlsOnMobile' => true,
    'decreaseLabel' => 'Decrease value',
    'increaseLabel' => 'Increase value',
    'hint' => null,
    'livePreview' => false,
])

@if ($controls)
    <div
        {{ $attributes->class([
            'number-picker',
            'number-picker--controls-desktop-only' => !$controlsOnMobile,
        ]) }}
        x-data="numberPicker({
            options: {{ $options }},
            getValue: () => {{ $model }},
            setValue: value => {
                {{ $model }} = value;
                {{ $afterChange ?: '' }}
            },
            disabled: () => {{ $disabled }},
            format: {{ $format }},
            feedback: @js($options === 'bpmOptions'),
        })"
        x-effect="
            options = {{ $options }};
            {{ $model }};
            $nextTick(() => syncExternalValue())
        "
        @pointerdown="prepareFeedback()"
        @touchend="prepareFeedback()"
        @click.capture="prepareFeedback()"
        @picker:sync.window="$nextTick(() => syncExternalValue())"
    >
        <button
            type="button"
            aria-label="{{ $decreaseLabel }}"
            title="{{ $decreaseLabel }}"
            :disabled="!canGoPrevious()"
            @click.stop="previous()"
            @class([
                'number-picker__control',
                'number-picker__control--desktop-only' => !$controlsOnMobile,
            ])
        >
            &minus;
        </button>

        <div
            class="picker-column"
            x-ref="scroller"
            @scroll.throttle.16ms="updateWindowFromScroll()"
            @scroll.debounce.150ms="syncFromScroll()"
            @if ($hint)
                title="{{ $hint }}"
                aria-label="{{ $hint }}"
            @endif
        >
            <div class="picker-spacer" aria-hidden="true" :style="`height: ${topSpacerHeight}px; flex-shrink: 0`"></div>
            <template x-for="option in visibleOptions" :key="option">
                <div
                    class="picker-option"
                    :data-value="option"
                    x-text="format(option)"
                    @click.stop="select(option)"
                    :class="{ 'is-selected': isSelected(option) }"
                ></div>
            </template>
            <div class="picker-spacer" aria-hidden="true" :style="`height: ${bottomSpacerHeight}px; flex-shrink: 0`"></div>
        </div>

        <button
            type="button"
            aria-label="{{ $increaseLabel }}"
            title="{{ $increaseLabel }}"
            :disabled="!canGoNext()"
            @click.stop="next()"
            @class([
                'number-picker__control',
                'number-picker__control--desktop-only' => !$controlsOnMobile,
            ])
        >
            &plus;
        </button>
    </div>
@else
    <div
        {{ $attributes->class(['picker-column']) }}
        x-data="numberPicker({
            options: {{ $options }},
            getValue: () => {{ $model }},
            setValue: value => {
                {{ $model }} = value;
                {{ $afterChange ?: '' }}
            },
            disabled: () => {{ $disabled }},
            format: {{ $format }},
            feedback: @js($options === 'bpmOptions'),
        })"
        x-effect="
            options = {{ $options }};
            {{ $model }};
            $nextTick(() => syncExternalValue())
        "
        x-ref="scroller"
        @pointerdown="prepareFeedback()"
        @touchend="prepareFeedback()"
        @click.capture="prepareFeedback()"
        @picker:sync.window="$nextTick(() => syncExternalValue())"
        @scroll.throttle.16ms="updateWindowFromScroll()"
            @scroll.debounce.150ms="syncFromScroll()"
        @if ($livePreview)
            @scroll.throttle.16ms="previewFromScroll()"
        @endif
    >
        <div class="picker-spacer" aria-hidden="true" :style="`height: ${topSpacerHeight}px; flex-shrink: 0`"></div>
            <template x-for="option in visibleOptions" :key="option">
            <div
                class="picker-option"
                :data-value="option"
                x-text="format(option)"
                @click.stop="select(option)"
                :class="{ 'is-selected': isSelected(option) }"
            ></div>
        </template>
            <div class="picker-spacer" aria-hidden="true" :style="`height: ${bottomSpacerHeight}px; flex-shrink: 0`"></div>
    </div>
@endif