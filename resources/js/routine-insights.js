export function registerRoutineInsights(Alpine) {
    Alpine.data('routineInsights', (canUseInsights, csrf) => ({
        routine: null,
        steps: [],
        insights: [],
        editing: null,
        stepId: '',
        content: '',
        loading: false,
        loadFailed: false,
        busy: false,
        error: '',
        requestId: 0,
        pendingDelete: null,
        confirmModal: { isOpen: false, title: 'Delete this insight?', message: 'This insight will be permanently deleted.', confirmLabel: 'Delete' },

        open(routine) {
            if (this.busy || this.$refs.insightsDialog.open) return;
            this.routine = routine;
            this.steps = [];
            this.insights = [];
            this.error = '';
            this.loadFailed = false;
            this.resetForm();
            this.$refs.insightsDialog.showModal();
            if (canUseInsights) this.load();
        },

        close() {
            if (this.confirmModal.isOpen) {
                this.closeConfirmModal();
                return;
            }
            if (!this.busy) this.$refs.insightsDialog.close();
        },

        async request(url, method = 'GET', data) {
            const response = await fetch(url, {
                method,
                credentials: 'same-origin',
                cache: 'no-store',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-CSRF-TOKEN': csrf,
                },
                ...(data === undefined ? {} : { body: JSON.stringify(data) }),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok) {
                throw new Error(Object.values(result.errors || {}).flat()[0]
                    || (response.status === 403 ? 'Insights require Pro access.' : 'Unable to save or load insights. Please try again.'));
            }
            return result;
        },

        apply(result) {
            this.steps = result.steps;
            this.insights = result.insights;
            this.$dispatch('routine-insights-updated', { id: this.routine.id, count: this.insights.length });
        },

        async load() {
            const id = ++this.requestId;
            this.loading = true;
            this.loadFailed = false;
            this.error = '';
            try {
                const result = await this.request(this.routine.url);
                if (id === this.requestId) {
                    this.apply(result);
                    this.resetForm();
                }
            } catch (error) {
                if (id === this.requestId) {
                    this.error = error.message;
                    this.loadFailed = true;
                }
            } finally {
                if (id === this.requestId) this.loading = false;
            }
        },

        insightForContext(value) {
            return this.insights.find(note => value === ''
                ? note.step_id === null && note.exercise_name === null
                : note.step_id !== null && String(note.step_id) === String(value));
        },

        resetForm() {
            this.stepId = '';
            this.selectContext();
        },

        selectContext() {
            const note = this.insightForContext(this.stepId);
            this.editing = note || null;
            this.content = note?.content || '';
            this.error = '';
        },

        edit(note) {
            this.editing = note;
            this.stepId = note.step_id !== null ? String(note.step_id) : (note.exercise_name ? 'deleted' : '');
            this.content = note.content;
            this.error = '';
            this.$nextTick(() => this.$refs.content?.focus());
        },

        async save() {
            if (!canUseInsights || this.busy || this.loading || this.loadFailed || !this.content.trim()) return;
            const existing = this.stepId === 'deleted' ? null : this.insightForContext(this.stepId);
            if (existing && !this.editing) {
                this.error = 'Edit the existing insight instead.';
                return;
            }
            this.busy = true;
            this.error = '';
            const data = { content: this.content };
            const original = this.editing
                ? (this.editing.step_id !== null ? String(this.editing.step_id) : (this.editing.exercise_name ? 'deleted' : ''))
                : null;
            if (this.stepId !== 'deleted' && this.stepId !== original) {
                data.step_id = this.stepId ? Number(this.stepId) : null;
            }
            try {
                this.apply(await this.request(this.editing?.url || this.routine.url, this.editing ? 'PATCH' : 'POST', data));
                if (this.stepId === 'deleted') {
                    const updated = this.insights.find(note => note.id === this.editing?.id);
                    if (updated) this.edit(updated);
                    else this.resetForm();
                } else {
                    this.selectContext();
                }
            } catch (error) {
                this.error = error.message;
            } finally {
                this.busy = false;
            }
        },

        remove(note) {
            if (!canUseInsights || this.busy || this.confirmModal.isOpen) return;
            this.pendingDelete = note;
            this.confirmModal.isOpen = true;
            this.$refs.insightConfirmation.showModal();
        },

        closeConfirmModal() {
            this.confirmModal.isOpen = false;
            this.pendingDelete = null;
            if (this.$refs.insightConfirmation.open) this.$refs.insightConfirmation.close();
        },

        async confirmModalAction() {
            const note = this.pendingDelete;
            if (!canUseInsights || this.busy || !note) return;
            this.closeConfirmModal();
            this.busy = true;
            this.error = '';
            try {
                this.apply(await this.request(note.url, 'DELETE'));
                if (this.editing?.id === note.id) this.resetForm();
            } catch (error) {
                this.error = error.message;
            } finally {
                this.busy = false;
            }
        },

        context(note) {
            return note.exercise_name
                ? note.exercise_name + (note.step_id === null ? ' (removed exercise)' : '')
                : 'Entire routine';
        },

        formatDate(value) {
            return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value));
        },
    }));
}
