<?php

use App\Http\Controllers\ArticleSearchController;
use App\Http\Controllers\Auth\LoginController;
use App\Http\Controllers\Billing\BillingPortalController;
use App\Http\Controllers\Billing\LifetimeProCheckoutController;
use App\Http\Controllers\Billing\MonthlyProCheckoutController;
use App\Http\Controllers\BillingPageController;
use App\Http\Controllers\ChatController;
use App\Http\Controllers\FreeExerciseImportPreferenceController;
use App\Http\Controllers\LocalRoutineImportController;
use App\Http\Controllers\PostController;
use App\Http\Controllers\PracticeRoutineController;
use App\Http\Controllers\PracticeRoutineInsightController;
use App\Http\Controllers\PracticeRoutineStepController;
use App\Http\Controllers\ProductEventController;
use App\Http\Controllers\PulsePresetController;
use App\Http\Controllers\RandomizedSessionController;
use App\Http\Controllers\RoutineTemplateController;
use App\Http\Controllers\SharedRoutineController;
use App\Http\Controllers\SaveRoutineTemplateController;
use App\Http\Controllers\SitemapController;
use App\Http\Controllers\TrialController;
use App\Http\Controllers\ContentQuestionController;
use App\Http\Controllers\WelcomeController;
use App\Http\Middleware\ProfileHomeRequest;
use Illuminate\Support\Facades\Route;

Route::view('/explore', 'explore.index')->name('explore.index');
Route::view('/settings', 'settings.index')->name('settings.index');

Route::get('/', [WelcomeController::class, 'index'])
    ->middleware(ProfileHomeRequest::class)
    ->name('welcome');

Route::get('/auth/google', [LoginController::class, 'redirectToProvider'])
    ->name('auth.google');

Route::get('/sitemap.xml', [SitemapController::class, 'index'])
    ->name('sitemap');

Route::get('/chat', ChatController::class)
    ->name('chat.index');

Route::post('/chat/search', ArticleSearchController::class)
    ->middleware('throttle:article-search')
    ->name('chat.search');

Route::post('/chat/questions', ContentQuestionController::class)
    ->middleware('throttle:content-questions')
    ->name('chat.questions.store');

Route::get('/auth/google/callback', [LoginController::class, 'handleProviderCallback'])
    ->name('auth.google.callback');

/* BLOG */
Route::redirect('/blog', '/en/blog');
Route::redirect('/routines', '/en/routines');

Route::prefix('{locale}')
    ->whereIn('locale', ['es', 'en'])
    ->middleware('setLocale')
    ->group(function () {
        Route::get('/blog', [PostController::class, 'index'])
            ->name('blog.index');

        Route::get('/blog/{slug}', [PostController::class, 'show'])
            ->name('blog.show');

        Route::get('/routines', [
            RoutineTemplateController::class,
            'index',
        ])->name('routines.index');

        Route::get('/shared/{token}', [SharedRoutineController::class, 'show'])->name('shared.show');

        Route::get('/routines/{slug}', [
            RoutineTemplateController::class,
            'show',
        ])->name('routines.show');
    });

Route::post('/analytics/events', ProductEventController::class)
    ->middleware('throttle:product-analytics')
    ->name('analytics.events.store');

// TODOS LOS USUARIOS AUTENTICADOS
Route::view('/account/profile', 'profile.edit')
    ->middleware('auth')
    ->name('profile.edit');

Route::get('/account/billing', BillingPageController::class)
    ->middleware(['auth', 'verified'])
    ->name('billing.index');

Route::get('/account/my-routines', [SharedRoutineController::class, 'index'])
    ->middleware('auth')->name('account.my-routines');

Route::post('/shared/{practiceRoutine}', [SharedRoutineController::class, 'store'])
    ->middleware(['auth', 'can:use-paid-pro'])->name('shared.store');

Route::patch('/shared/{sharedRoutine}/toggle', [SharedRoutineController::class, 'toggle'])
    ->middleware('auth')->name('shared.toggle');

Route::post('/shared/{sharedRoutine}/save-copy', [SharedRoutineController::class, 'saveCopy'])
    ->middleware(['auth', 'can:use-pro'])->name('shared.save-copy');

Route::middleware(['auth', 'can:use-paid-pro'])
    ->prefix('/account/routines/{practiceRoutine}/insights')
    ->name('account.routine-insights.')
    ->group(function () {
        Route::get('/', [PracticeRoutineInsightController::class, 'index'])->name('index');
        Route::post('/', [PracticeRoutineInsightController::class, 'store'])->name('store');
        Route::patch('/{insight}', [PracticeRoutineInsightController::class, 'update'])->name('update');
        Route::delete('/{insight}', [PracticeRoutineInsightController::class, 'destroy'])->name('destroy');
    });

// CHECKOUT
Route::post(
    '/billing/pro/monthly/checkout',
    MonthlyProCheckoutController::class
)
    ->middleware('auth')
    ->name('billing.pro.monthly.checkout');

Route::post(
    '/billing/pro/lifetime/checkout',
    LifetimeProCheckoutController::class
)
    ->middleware('auth')
    ->name('billing.pro.lifetime.checkout');

Route::post(
    '/account/billing/portal',
    BillingPortalController::class
)
    ->middleware(['auth', 'verified'])
    ->name('billing.portal');

// ROUTINES
Route::middleware(['auth', 'can:use-pro'])->group(function () {
    Route::patch(
        '/practice-settings/free-exercise-import-prompt',
        FreeExerciseImportPreferenceController::class
    )->name('practice-settings.free-exercise-import-prompt');

    // ROUTINES
    Route::post(
        '/practice-routines/import-local',
        LocalRoutineImportController::class
    )->name('practice-routines.import-local');

    Route::post(
        '/practice-routines',
        [PracticeRoutineController::class, 'store']
    )->name('practice-routines.store');

    Route::patch(
        '/practice-routines/{practiceRoutine}',
        [PracticeRoutineController::class, 'update']
    )->name('practice-routines.update');

    Route::delete(
        '/practice-routines/{practiceRoutine}',
        [PracticeRoutineController::class, 'destroy']
    )->name('practice-routines.destroy');

    Route::patch(
        '/practice-routines/{practiceRoutine}/move',
        [PracticeRoutineController::class, 'move']
    )->name('practice-routines.move');


    // EXERCISES
    Route::post('/practice-routines/{practiceRoutine}/steps',
        [PracticeRoutineStepController::class, 'store'])
    ->name('practice-routine-steps.store');

    Route::patch(
        '/practice-routine-steps/{practiceRoutineStep}',
        [PracticeRoutineStepController::class, 'update']
    )->name('practice-routine-steps.update');

    Route::delete(
        '/practice-routine-steps/{practiceRoutineStep}',
        [PracticeRoutineStepController::class, 'destroy']
    )->name('practice-routine-steps.destroy');


    Route::patch('/practice-routine-steps/{practiceRoutineStep}/move',
        [PracticeRoutineStepController::class, 'move'])->name('practice-routine-steps.move');

    Route::post('/practice-routine-steps/{practiceRoutineStep}/duplicate',
        [PracticeRoutineStepController::class, 'duplicate'])->name('practice-routine-steps.duplicate');

    Route::post('/practice-routine-steps/undo-delete',
        [PracticeRoutineStepController::class, 'restoreDeleted'])->name('practice-routine-steps.undo-delete');

    // PULSE PATTERNS
    Route::post('/pulse-presets',
        [PulsePresetController::class, 'store'])
    ->name('pulse-presets.store');

    Route::get('/pulse-presets',
        [PulsePresetController::class, 'index'])
    ->name('pulse-presets.index');

    Route::patch('/pulse-presets/{pulsePreset}',
        [PulsePresetController::class, 'update'])
    ->name('pulse-presets.update');

    Route::delete('/pulse-presets/{pulsePreset}',
        [PulsePresetController::class, 'destroy'])
    ->name('pulse-presets.destroy');

    // RANDOMIZED CREATIVE SESSIONS
    Route::get('/randomized-sessions',
        [RandomizedSessionController::class, 'index'])
    ->name('randomized-sessions.index');

    Route::post('/randomized-sessions',
        [RandomizedSessionController::class, 'store'])
    ->name('randomized-sessions.store');

    Route::patch('/randomized-sessions/{randomizedSession}',
        [RandomizedSessionController::class, 'update'])
    ->name('randomized-sessions.update');

    Route::delete('/randomized-sessions/{randomizedSession}',
        [RandomizedSessionController::class, 'destroy'])
    ->name('randomized-sessions.destroy');
});

Route::middleware(['auth', 'verified'])->group(function () {
    // TRIAL MODE
    Route::post('/trial/activate',
        [TrialController::class, 'activate'])
    ->name('trial.activate');

    Route::post('/trial/heartbeat',
        [TrialController::class, 'heartbeat'])
    ->name('trial.heartbeat');

    Route::post('/trial/resume',
        [TrialController::class, 'resume'])
    ->name('trial.resume');

    Route::post('/trial/pause',
        [TrialController::class, 'pause'])
    ->name('trial.pause');
});


Route::post(
    '/routines/{routineTemplate}/save-copy',
    SaveRoutineTemplateController::class
)
    ->middleware(['auth', 'can:use-pro'])
    ->name('routines.save-copy');
