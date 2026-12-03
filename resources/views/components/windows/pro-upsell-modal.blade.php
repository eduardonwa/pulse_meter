@props(['viewerType'])

<dialog class="practice-limit-dialog"
    x-data="{ reason: 'routine' }"
    @open-pro-upsell.window="reason = $event.detail?.reason || 'routine'; if (!$el.open) $el.showModal()"
    @close-pro-upsell.window="if ($el.open) $el.close()"
    @click.self="$el.close()"
>
    <header>
        <strong x-text="reason === 'exercise' ? 'Exercise limit reached' : 'Save more routines with Pro'"></strong>
    </header>
    <div>
        <p x-show="reason === 'exercise'">You've reached the exercise limit for your current plan.</p>
        <p x-show="reason !== 'exercise'">You've reached a limit for saving this routine.</p>
        <p>Dorelog Pro includes up to 20 exercises per routine, unlimited routines and playlists, and longer exercise durations.</p>
        @if ($viewerType === 'guest')
            <p>Create a free account to explore advanced features with Trial Mode. Pause and resume your trial anytime.</p>
        @endif
    </div>
    <footer class="practice-limit-dialog__actions">
        <button class="button" data-type="outline" type="button" @click="$el.closest('dialog').close()">Not now</button>
        @if ($viewerType === 'guest')
            <a class="button" data-type="primary" href="{{ route('register') }}">Create a free account</a>
        @else
            <a class="button" data-type="primary" href="{{ route('billing.index') }}">Explore Pro</a>
        @endif
    </footer>
</dialog>
