@props(['viewerType'])

@php
    $trial = $viewerType === 'free' ? auth()->user()?->trialEntitlement()->first() : null;
    $showPreviewCta = $viewerType === 'guest'
        || ($viewerType === 'free' && (! $trial || in_array($trial->status, ['completed', 'expired'], true)));
@endphp

@if ($showPreviewCta)
    <section class="practice-preview-cta">
        <strong>Practice the full routine</strong>
        @guest
            <p>Create a free account to try Dorelog's advanced features for one hour. Pause your trial anytime and pick up where you left off.</p>
            <a class="button" data-type="outline" href="{{ route('register') }}">Create a free account</a>
        @else
            @if (! $trial)
                <p>Experience Dorelog's advanced features for one hour. Pause your trial anytime and pick up where you left off.</p>
                @if (auth()->user()->hasVerifiedEmail())
                    <form method="POST" action="{{ route('trial.activate') }}">
                        @csrf
                        <button class="button" data-type="outline" type="submit">Activate Trial Mode</button>
                    </form>
                @else
                    <a class="button" data-type="outline" href="{{ route('verification.notice') }}">Verify your email to try Trial Mode</a>
                @endif
            @else
                <p>Unlock full routines and additional practice tools with Dorelog Pro.</p>
                <a class="button" data-type="outline" href="{{ route('billing.index') }}">Explore Pro</a>
            @endif
        @endguest
    </section>
@endif
