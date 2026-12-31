<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            if (!Schema::hasColumn('users', 'aadhaar_document_path')) {
                $table->string('aadhaar_document_path', 255)->nullable()->after('aadhaar_number');
            }
            if (!Schema::hasColumn('users', 'aadhaar_document_name')) {
                $table->string('aadhaar_document_name', 255)->nullable()->after('aadhaar_document_path');
            }
            if (!Schema::hasColumn('users', 'aadhaar_document_mime')) {
                $table->string('aadhaar_document_mime', 100)->nullable()->after('aadhaar_document_name');
            }
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $columns = array_filter([
                Schema::hasColumn('users', 'aadhaar_document_path') ? 'aadhaar_document_path' : null,
                Schema::hasColumn('users', 'aadhaar_document_name') ? 'aadhaar_document_name' : null,
                Schema::hasColumn('users', 'aadhaar_document_mime') ? 'aadhaar_document_mime' : null,
            ]);

            if ($columns !== []) {
                $table->dropColumn($columns);
            }
        });
    }
};
