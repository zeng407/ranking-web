@extends('admin.layouts.app', ['title' => '管理後台 - 檢舉留言'])

@section('content')
<div class="container">
    <h1>待審核的檢舉留言</h1>
    @forelse ($comments as $comment)
        <article class="card mb-3">
            <div class="card-body" v-pre>
                <h2 class="h5">留言 #{{ $comment->id }} · {{ $comment->nickname }}</h2>
                <p class="text-break">{{ $comment->content }}</p>
                <ul>
                    @foreach ($comment->abuse_reports as $report)
                        <li class="text-break">{{ $report->created_at }}：{{ $report->reason ?: '未提供檢舉原因' }}
                            @if ($report->comment_content !== $comment->content)
                                <br>檢舉時的內容：{{ $report->comment_content }}
                            @endif
                        </li>
                    @endforeach
                </ul>
                <form method="post" action="{{ route('admin.reported-comments.review', $comment->id) }}">
                    @csrf
                    <input type="hidden" name="last_report" value="{{ $comment->abuse_reports->max('id') }}">
                    <input type="hidden" name="content_hash" value="{{ hash('sha256', $comment->content) }}">
                    <button name="decision" value="approved" class="btn btn-success">核准，保留留言</button>
                    <button name="decision" value="deleted" class="btn btn-danger" onclick="return confirm('確定刪除這則留言並結案？')">刪除留言</button>
                </form>
            </div>
        </article>
    @empty
        <p>目前沒有待審核的留言。</p>
    @endforelse
    {{ $comments->links() }}
</div>
@endsection
