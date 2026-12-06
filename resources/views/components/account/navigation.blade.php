<nav class="account-page__navigation" aria-label="Account">
    @foreach ([
        ['route' => 'account.my-routines', 'label' => 'My Routines', 'icon' => 'heroicon-o-musical-note'],
        ['route' => 'profile.edit', 'label' => 'Profile', 'icon' => 'heroicon-o-user'],
        ['route' => 'billing.index', 'label' => 'Plans & billing', 'icon' => 'heroicon-o-credit-card'],
    ] as $item)
        <a href="{{ route($item['route']) }}" wire:navigate
            @class(['account-page__link', 'is-selected' => request()->routeIs($item['route'])])
            @if (request()->routeIs($item['route'])) aria-current="page" @endif>
            <x-dynamic-component :component="$item['icon']" width="20" height="20" aria-hidden="true" />
            <span>{{ $item['label'] }}</span>
        </a>
    @endforeach
</nav>
