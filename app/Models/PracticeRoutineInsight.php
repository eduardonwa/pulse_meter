<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PracticeRoutineInsight extends Model
{
    public function routine(): BelongsTo
    {
        return $this->belongsTo(PracticeRoutine::class, 'practice_routine_id');
    }

    public function step(): BelongsTo
    {
        return $this->belongsTo(PracticeRoutineStep::class, 'practice_routine_step_id');
    }
}
