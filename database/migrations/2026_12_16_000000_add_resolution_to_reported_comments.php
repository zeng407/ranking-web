<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration {
    public function up()
    {
        Schema::table('reported_comments', function (Blueprint $table) {
            $table->string('resolution', 16)->nullable();
            $table->index(['comment_id', 'resolution']);
        });
    }

    public function down()
    {
        Schema::table('reported_comments', fn (Blueprint $table) => $table->dropIndex(['comment_id', 'resolution']));
        Schema::table('reported_comments', fn (Blueprint $table) => $table->dropColumn('resolution'));
    }
};
