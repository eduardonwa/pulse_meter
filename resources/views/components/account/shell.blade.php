<div class="account-page__shell">
    <aside class="account-page__sidebar">
        <h1 class="account-page__sidebar-title">Account</h1>
        <x-account.navigation />
    </aside>

    <div class="account-page__panel">
        {{ $slot }}
    </div>
</div>
