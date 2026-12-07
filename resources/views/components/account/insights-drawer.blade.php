@props(['canUseInsights'])

<dialog id="routine-insights-drawer" class="insights-drawer"
    x-ref="insightsDialog"
    aria-labelledby="routine-insights-title"
    x-data="routineInsights(@js($canUseInsights), @js(csrf_token()))"
    @open-routine-insights.window="open($event.detail)"
    @cancel.self.prevent="close()"
    @click.self="close()"
>
    <div class="insights-drawer__panel">
        <header class="insights-drawer__header">
            <div>
                <h2 id="routine-insights-title">Insights</h2>
                <p x-text="routine?.name"></p>
            </div>
            <button class="button" data-type="icon" type="button" aria-label="Close insights" autofocus
                :disabled="busy" @click="close()">
                <x-heroicon-o-x-mark />
            </button>
        </header>

        @if ($canUseInsights)
            <div class="insights-drawer__body">
                <p role="status" x-show="loading" x-cloak>Loading insights…</p>
                <p role="alert" class="insights-drawer__error" x-show="error" x-text="error" x-cloak></p>
                <button class="button" data-type="outline" type="button" x-show="loadFailed" x-cloak @click="load()">Try again</button>

                <div x-show="!loading && !loadFailed" x-cloak>
                    <p class="insights-drawer__empty" x-show="!insights.length">No insights yet.</p>
                    <div class="insights-drawer__list">
                        <template x-for="note in insights" :key="note.id">
                            <article class="insights-drawer__note">
                                <p class="insights-drawer__meta" x-text="context(note)"></p>
                                <p class="insights-drawer__content" x-text="note.content"></p>
                                <footer class="insights-drawer__note-footer">
                                    <time :datetime="note.created_at" x-text="formatDate(note.created_at)"></time>
                                    <button type="button" class="button" data-type="icon-text" :disabled="busy" @click="edit(note)">Edit</button>
                                    <button type="button" class="button" data-type="icon-text" :disabled="busy" @click="remove(note)">Delete</button>
                                </footer>
                            </article>
                        </template>
                    </div>

                    <form class="insights-drawer__form" @submit.prevent="save()">
                        <h3 x-text="editing ? 'Edit insight' : 'New insight'"></h3>
                        <label for="insight-step">Related to</label>
                        <select id="insight-step" x-model="stepId" :disabled="busy" @change="selectContext()">
                            <option value="" x-text="insightForContext('') ? 'Entire routine (edit existing)' : 'Entire routine'">Entire routine</option>
                            <template x-for="step in steps" :key="step.id">
                                <option :value="String(step.id)" x-text="step.name + (insightForContext(step.id) ? ' (edit existing)' : '')"></option>
                            </template>
                            <template x-if="editing && editing.step_id === null && editing.exercise_name">
                                <option value="deleted" x-text="editing.exercise_name + ' (removed exercise)'"></option>
                            </template>
                        </select>
                        <label for="insight-content">Insight</label>
                        <textarea id="insight-content" rows="4" maxlength="5000" required
                            x-model="content" x-ref="content" :disabled="busy" placeholder="What did you discover?"></textarea>
                        <button class="button" data-type="primary" type="submit" :disabled="busy || !content.trim()"
                            x-text="busy ? 'Please wait…' : (editing ? 'Update insight' : 'Save insight')">Save insight</button>
                        <button class="button" data-type="outline" type="button" :disabled="busy" @click="resetForm()" x-show="editing">Cancel edit</button>
                    </form>
                </div>
            </div>
        @else
            <div class="insights-drawer__body insights-drawer__locked">
                <div class="insights-drawer__preview" inert aria-hidden="true">
                    <article class="insights-drawer__note">
                        <p class="insights-drawer__meta">Exercise 1</p>
                        <p>Keep the picking motion small during string changes.</p>
                        <p class="insights-drawer__meta">Practice notes</p>
                    </article>
                    <div class="insights-drawer__form">
                        <h3>New insight</h3>
                        <label>Related to</label>
                        <select disabled><option>Entire routine</option></select>
                        <label>Insight</label>
                        <textarea rows="4" disabled placeholder="What did you discover?"></textarea>
                        <button class="button" data-type="primary" disabled>Save insight</button>
                    </div>
                </div>
                <div class="insights-drawer__upsell">
                    <x-lucide-lightbulb aria-hidden="true" />
                    <h3>Remember what you discover</h3>
                    <p>Insights are available with Dorelog Pro. Keep personal notes on your routines and individual exercises.</p>
                    <a class="button" data-type="primary" href="{{ route('billing.index') }}">Explore Pro</a>
                </div>
            </div>
        @endif
    </div>

    @if ($canUseInsights)
        <dialog class="insights-confirmation" x-ref="insightConfirmation"
            aria-label="Delete insight"
            @cancel.stop.prevent="closeConfirmModal()"
        >
            <x-windows.confirm-modal />
        </dialog>
    @endif
</dialog>
