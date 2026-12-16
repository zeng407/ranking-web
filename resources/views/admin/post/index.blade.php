@extends('admin.layouts.app', ['title' => __('管理後台 - 貼文管理')])

@section('header')
<style>
    .post-filters, .post-previews { display:grid; gap:.5rem; }
    .post-filters { grid-template-columns:repeat(2,minmax(0,1fr)); }
    .post-filters label { min-width:0; margin:0; }
    .post-filters .form-control, .post-filters .btn, .post-open { min-height:44px; }
    .post-filters .title-filter, .post-filters .filter-actions { grid-column:1/-1; }
    .post-previews { grid-template-columns:repeat(3,minmax(0,1fr)); }
    .post-previews img { width:100%; aspect-ratio:4/3; object-fit:contain; background:#f4f5f6; border-radius:.25rem; }
    .post-entry { overflow-wrap:anywhere; }
    @media (min-width:768px) {
        .post-filters { grid-template-columns:2fr repeat(4,minmax(0,1fr)); }
        .post-filters .title-filter { grid-column:auto; }
        .post-previews { grid-template-columns:repeat(6,minmax(0,1fr)); }
    }
</style>
@endsection

@section('content')
<div class="container py-3">
    <h1 class="h3">貼文管理</h1>
    <form action="{{ route('admin.post.index') }}" method="get" class="post-filters card-body border rounded mb-4">
        <label class="title-filter">文章標題<input class="form-control" name="title" type="search" value="{{ $filters['title'] ?? '' }}"></label>
        <label>上傳日起<input class="form-control" name="from" type="date" value="{{ $filters['from'] ?? '' }}"></label>
        <label>上傳日迄<input class="form-control" name="to" type="date" value="{{ $filters['to'] ?? '' }}"></label>
        @foreach (['access' => ['公開狀態', ['public'=>'公開', 'private'=>'私人', 'password'=>'密碼保護']], 'restricted' => ['內容分級', [0=>'一般', 1=>'限制級']]] as $key => [$label, $options])
            <label>{{ $label }}<select class="form-control" name="{{ $key }}">
                <option value="">全部</option>
                @foreach ($options as $value => $name)
                    <option value="{{ $value }}" {{ (string)($filters[$key] ?? '') === (string)$value ? 'selected' : '' }}>{{ $name }}</option>
                @endforeach
            </select></label>
        @endforeach
        <div class="filter-actions">
            <button class="btn btn-primary">搜尋</button>
            <a class="btn btn-outline-secondary" href="{{ route('admin.post.index') }}">清除條件</a>
        </div>
    </form>
    @forelse ($posts as $post)
        <article class="post-entry card mb-3" v-pre>
            <div class="card-body">
                <div class="small text-muted mb-1">#{{ $post->id }} · {{ $post->created_at->format('Y-m-d H:i') }}</div>
                <h2 class="h5">{{ $post->title }}</h2>
                <span class="badge badge-secondary">{{ $post->post_policy?->getAccessPolicyEnum() }}</span>
                <span class="badge {{ $post->is_censored ? 'badge-danger' : 'badge-light' }}">{{ $post->is_censored ? '限制級' : '一般' }}</span>
                <p class="my-2">{{ $post->description }}</p>
                <div class="small text-muted mb-3">會員：{{ $post->user?->name ?? '—' }} {{ $post->user?->email }} · 素材 {{ $post->elements_count }} 件</div>
                <div class="post-previews">
                    @forelse ($previews->get($post->id, []) as $preview)
                        <img src="{{ $preview->url }}" alt="{{ $preview->title ?: '素材預覽 '.$preview->position }}" loading="lazy">
                    @empty
                        <span class="text-muted">無預覽圖</span>
                    @endforelse
                </div>
                <a class="post-open btn btn-outline-primary mt-3" href="{{ route('admin.post.show', $post->id) }}">查看貼文</a>
            </div>
        </article>
    @empty
        <p>沒有符合條件的貼文</p>
    @endforelse
    {{ $posts->links() }}
</div>
@endsection
