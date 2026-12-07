@props([
    'label' => 'Actions',
    'inlineDesktop' => false,
])

<div {{ $attributes->class(['action-menu', 'action-menu--inline-desktop' => $inlineDesktop]) }}
    x-data="{ actionMenuOpen: false }"
    @click.outside="actionMenuOpen = false"
    @keydown.escape="if (actionMenuOpen) { actionMenuOpen = false; $refs.actionMenuTrigger.focus(); $event.stopPropagation(); }"
>
    <button type="button" class="button action-menu__trigger" data-type="action-exercise"
        aria-label="{{ $label }}"
        :aria-expanded="actionMenuOpen.toString()"
        x-ref="actionMenuTrigger"
        @click.stop="actionMenuOpen = !actionMenuOpen"
    >
        <x-heroicon-o-ellipsis-horizontal aria-hidden="true" />
    </button>

    <div class="action-menu__panel"
        :class="{ 'is-open': actionMenuOpen }"
        @click.stop="if ($event.target.closest('a[href], button:not(:disabled)')) actionMenuOpen = false"
    >
        {{ $slot }}
    </div>
</div>
