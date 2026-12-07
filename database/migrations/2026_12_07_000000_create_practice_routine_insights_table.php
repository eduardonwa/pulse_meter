<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('practice_routine_insights', function (Blueprint $table) {
            $table->id();
            $table->foreignId('practice_routine_id')->constrained()->cascadeOnDelete();
            $table->foreignId('practice_routine_step_id')->nullable()
                ->constrained('practice_routine_steps')->nullOnDelete();
            $table->string('exercise_name')->nullable();
            $table->text('content');
            $table->timestamps();
            $table->index(['practice_routine_id', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('practice_routine_insights');
    }
};
