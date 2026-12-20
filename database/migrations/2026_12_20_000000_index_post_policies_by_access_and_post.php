<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('post_policies', function (Blueprint $table) {
            $table->index(['access_policy', 'post_id']);
        });
    }

    public function down(): void
    {
        Schema::table('post_policies', function (Blueprint $table) {
            $table->dropIndex(['access_policy', 'post_id']);
        });
    }
};
