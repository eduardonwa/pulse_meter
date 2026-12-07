@props(['routine', 'canUseInsights'])

<button class="button" data-type="icon-text" type="button"
    aria-haspopup="dialog"
    aria-controls="routine-insights-drawer"
    x-data="{ count: @js($canUseInsights ? (int) $routine->insights_count : 0) }"
    @routine-insights-updated.window="if ($event.detail.id === @js($routine->id)) count = $event.detail.count"
    @click="$dispatch('open-routine-insights', { id: @js($routine->id), name: @js($routine->name), url: @js($canUseInsights ? route('account.routine-insights.index', $routine) : null) })"
>
    <x-lucide-lightbulb aria-hidden="true" />
    <span x-text="count ? count + (count === 1 ? ' insight' : ' insights') : 'Add insight'">Add insight</span>
</button>
