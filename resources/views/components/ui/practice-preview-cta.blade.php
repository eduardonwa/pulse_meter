@props(['viewerType'])

@if (in_array($viewerType, ['guest', 'free'], true))
    <section class="trial-mode-banner">
        <div>
            <strong>Practice the full routine</strong>
            <p>Preview each exercise for up to 30 seconds.</p>
        </div>
        @guest
            <a class="button" href="{{ route('register') }}">Create a free account</a>
            <p>Register to try the full practice experience with Trial Mode.</p>
        @else
            @php($trial = auth()->user()->trialEntitlement()->first())
            @if (! $trial && auth()->user()->hasVerifiedEmail())
                <form method="POST" action="{{ route('trial.activate') }}">
                    @csrf
                    <button class="button" type="submit">Activate Trial Mode</button>
                </form>
            @elseif (! $trial)
                <a class="button" href="{{ route('verification.notice') }}">Verify your email to try Trial Mode</a>
            @elseif ($trial->status === 'paused')
                <p>Resume Trial Mode from the navigation bar to practice full exercise durations.</p>
            @else
                <a class="button" href="{{ route('billing.index') }}">Upgrade to Pro</a>
            @endif
        @endguest
    </section>
@endif
