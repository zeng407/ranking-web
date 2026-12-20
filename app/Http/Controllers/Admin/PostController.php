<?php

namespace App\Http\Controllers\Admin;

use App\Enums\PostAccessPolicy;
use App\Http\Controllers\Controller;
use App\Models\Post;
use App\Models\PostPolicy;
use App\Services\PostService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use App\Models\Element;

class PostController extends Controller
{
    protected PostService $postService;

    public function __construct(PostService $postService)
    {
        $this->postService = $postService;
    }

    public function indexPost(Request $request)
    {
        $filters = $request->validate([
            'title' => ['nullable', 'string', 'max:255'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => array_filter(['nullable', 'date_format:Y-m-d', $request->filled('from') ? 'after_or_equal:from' : null]),
            'access' => ['nullable', Rule::in([PostAccessPolicy::PUBLIC, PostAccessPolicy::PRIVATE, PostAccessPolicy::PASSWORD])],
            'restricted' => ['nullable', 'boolean'],
        ]);

        $query = Post::query();
        if ($request->filled('title')) {
            $query->whereRaw("title LIKE ? ESCAPE '!'", ['%'.strtr($filters['title'], ['!' => '!!', '%' => '!%', '_' => '!_']).'%']);
        }
        if ($request->filled('from')) {
            $query->where('created_at', '>=', $filters['from'].' 00:00:00');
        }
        if ($request->filled('to')) {
            $query->where('created_at', '<', \Carbon\Carbon::parse($filters['to'])->addDay()->startOfDay());
        }
        if ($request->filled('access')) {
            $query->whereIn('id', PostPolicy::select('post_id')->where('access_policy', $filters['access']));
        }
        if ($request->filled('restricted')) {
            $query->where('is_censored', $filters['restricted']);
        }
        // Keep the offset scan narrow. Only hydrate and count elements for the visible IDs.
        $posts = $query->orderByDesc('id')->paginate(10, ['id'])->appends($filters);
        $posts->setCollection(Post::with(['user', 'post_policy'])->withCount('elements')
            ->whereKey($posts->getCollection()->modelKeys())->orderByDesc('id')->get());

        $ranked = Element::query()->join('post_elements', 'elements.id', '=', 'post_elements.element_id')
            ->whereIn('post_elements.post_id', $posts->pluck('id'))
            ->where(fn ($q) => $q->where('elements.lowthumb_url', '!=', '')->orWhere('elements.thumb_url', '!=', ''))
            ->select('post_elements.post_id', 'elements.title')
            ->selectRaw("COALESCE(NULLIF(elements.lowthumb_url, ''), elements.thumb_url) AS url")
            ->selectRaw('ROW_NUMBER() OVER (PARTITION BY post_elements.post_id ORDER BY post_elements.id) AS position');
        $previews = DB::query()->fromSub($ranked, 'ranked')->where('position', '<=', 6)
            ->orderBy('post_id')->orderBy('position')->get()->groupBy('post_id');
        return view('admin.post.index', compact('posts', 'filters', 'previews'));
    }

    public function showPost($postId)
    {
        $post = Post::findOrFail($postId);
        return view('admin.post.show', compact('post'));
    }

    public function updatePost(Request $request, $postId)
    {
        $data = $request->validate([
            'title' => ['required', 'string', 'max:' . config('setting.post_title_size')],
            'description' => ['required', 'string', 'max:' . config('setting.post_description_size')],
            'policy.access_policy' => [
                'sometimes',
                'required',
                Rule::in([PostAccessPolicy::PUBLIC , PostAccessPolicy::PRIVATE, PostAccessPolicy::PASSWORD ])
            ],
            'policy.password' => 'sometimes|required',
            'tags' => ['sometimes', 'array', 'between:0,' . config('setting.post_max_tags')],
            'tags.*' => ['sometimes','nullable', 'string', 'max:'.config('setting.tag_name_size')],
            'is_censored' => ['sometimes', 'boolean']
        ]);

        $post = Post::findOrFail($postId);
        $this->postService->update($post, $data);
        $this->postService->syncTags($post, data_get($data, 'tags', []));
        return redirect()->back()->with('success', 'Post updated successfully!');
    }

    public function deletePost($postId)
    {
        $post = Post::findOrFail($postId);
        $this->postService->delete($post);
        return redirect()->route('admin.post.index')->with('success', 'Post deleted successfully!');
    }
}
