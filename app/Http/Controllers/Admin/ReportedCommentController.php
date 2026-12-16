<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Models\Comment;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ReportedCommentController extends Controller
{
    public function index()
    {
        $pending = fn ($query) => $query->whereNull('resolution')->orderByDesc('id');
        $comments = Comment::whereHas('abuse_reports', fn ($q) => $q->whereNull('resolution'))
            ->with(['abuse_reports' => $pending])->orderByDesc('id')->paginate(10);
        return view('admin.reported-comments', compact('comments'));
    }

    public function review(Request $request, $commentId)
    {
        $data = $request->validate([
            'decision' => 'required|in:approved,deleted',
            'last_report' => 'required|integer|min:1',
            'content_hash' => 'required|string|size:64',
        ]);
        DB::transaction(function () use ($commentId, $data) {
            $comment = Comment::lockForUpdate()->findOrFail($commentId);
            $pending = $comment->abuse_reports()->whereNull('resolution');
            // Never apply a stale form to an edited comment or a new report.
            abort_unless((int) (clone $pending)->max('id') === (int) $data['last_report']
                && hash('sha256', $comment->content) === $data['content_hash'], 409, '留言或檢舉已更新，請重新整理。');
            $pending->where('id', '<=', $data['last_report'])->update(['resolution' => $data['decision']]);
            if ($data['decision'] === 'deleted') {
                $comment->delete();
            }
        });
        return redirect()->route('admin.reported-comments.index')->with('success',
            $data['decision'] === 'deleted' ? '已刪除留言。' : '已核准留言並結案。');
    }
}
