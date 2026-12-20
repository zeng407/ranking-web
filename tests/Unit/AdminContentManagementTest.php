<?php

namespace Tests\Unit;

use App\Enums\Role;
use App\Models\Comment;
use App\Models\Element;
use App\Models\Post;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AdminContentManagementTest extends TestCase
{
    private function loginAdmin()
    {
        $admin = User::factory()->create();
        $admin->roles()->attach(find_role_id(Role::ADMIN));
        $this->actingAs($admin);
    }

    public function test_filters_combine_and_include_the_whole_end_date()
    {
        $this->loginAdmin();
        foreach ([
            ['目標_文章', 'private', true, '2026-01-02 23:59:59'],
            ['目標A文章', 'private', true, '2026-01-02 12:00:00'],
            ['目標_隔日', 'private', true, '2026-01-03 00:00:00'],
            ['目標_前日', 'private', true, '2026-01-01 23:59:59'],
            ['目標_一般', 'private', false, '2026-01-02 00:00:00'],
            ['目標_公開', 'public', true, '2026-01-02 00:00:00'],
        ] as [$title, $access, $restricted, $date]) {
            $post = Post::factory()->create(['title' => $title, 'is_censored' => $restricted, 'created_at' => $date]);
            $post->post_policy()->create(['access_policy' => $access]);
            if ($title === '目標_文章') {
                $post->elements()->attach(Element::factory()->create(['thumb_url' => '/demo-thumb.jpg']));
            }
        }
        $this->get(route('admin.post.index', ['title' => '目標_', 'restricted' => 1, 'access' => 'private',
            'from' => '2026-01-02', 'to' => '2026-01-02']))
            ->assertOk()->assertSee('/demo-thumb.jpg')->assertViewHas('posts', fn ($p) => $p->pluck('title')->all() === ['目標_文章']);
        $this->get(route('admin.post.index', ['restricted' => 0, 'to' => '2026-01-02']))
            ->assertOk()->assertViewHas('posts', fn ($p) => $p->pluck('title')->all() === ['目標_一般']);
        $this->get(route('admin.post.index', ['from' => '2026-01-03', 'to' => '2026-01-02']))->assertSessionHasErrors('to');
    }

    public function test_private_page_101_only_counts_elements_for_the_visible_posts()
    {
        $this->loginAdmin();
        $oldest = Post::factory()->create();
        $oldest->post_policy()->create(['access_policy' => 'private']);
        $oldest->elements()->attach(Element::factory()->create(['thumb_url' => '/oldest.jpg']));
        $second = Post::factory()->create();
        $second->post_policy()->create(['access_policy' => 'private']);

        foreach (array_chunk(range(1, 1000), 100) as $batch) {
            DB::table('posts')->insert(array_map(fn ($i) => [
                'serial' => sprintf('deep%04d', $i), 'created_at' => now(),
            ], $batch));
        }
        foreach (Post::where('id', '>', $second->id)->pluck('id')->chunk(100) as $ids) {
            DB::table('post_policies')->insert($ids->map(fn ($id) => [
                'post_id' => $id, 'access_policy' => 'private',
            ])->all());
        }
        Post::factory()->create()->post_policy()->create(['access_policy' => 'public']);
        $deleted = Post::factory()->create();
        $deleted->post_policy()->create(['access_policy' => 'private']);
        $deleted->delete();

        DB::enableQueryLog();
        $page = $this->get(route('admin.post.index', ['access' => 'private', 'page' => 101]))
            ->assertOk()->assertSee('/oldest.jpg')->viewData('posts');
        $queries = collect(DB::getQueryLog())->pluck('query');
        DB::disableQueryLog();

        $this->assertSame(1002, $page->total());
        $this->assertSame([$second->id, $oldest->id], $page->pluck('id')->all());
        $this->assertSame([0, 1], $page->pluck('elements_count')->all());
        $this->assertStringContainsString('access=private', $page->previousPageUrl());
        $this->assertFalse($queries->contains(fn ($sql) =>
            str_contains($sql, 'elements_count') && str_contains(strtolower($sql), 'offset')
        ));

        $this->get(route('admin.post.index', ['access' => 'private', 'page' => 102]))
            ->assertOk()->assertViewHas('posts', fn ($posts) => $posts->isEmpty() && $posts->total() === 1002);
    }

    public function test_each_post_previews_its_first_six_available_thumbnails()
    {
        $this->loginAdmin();
        Post::factory()->create(); // No images.
        foreach (['alpha', 'beta'] as $prefix) {
            $post = Post::factory()->create();
            $post->elements()->attach(Element::factory()->create(['thumb_url' => '']));
            for ($i = 1; $i <= 7; $i++) {
                $post->elements()->attach(Element::factory()->create(['thumb_url' => "/$prefix-$i.jpg"]));
            }
        }
        $response = $this->get(route('admin.post.index'))->assertOk()->assertSee('無預覽圖');
        foreach (['alpha', 'beta'] as $prefix) {
            $response->assertSeeInOrder(array_map(fn ($i) => "/$prefix-$i.jpg", range(1, 6)))
                ->assertDontSee("/$prefix-7.jpg");
        }
    }

    public function test_review_closes_pending_reports_and_new_reports_can_be_reviewed_again()
    {
        $this->loginAdmin();
        $comment = Comment::create(['anonymous_id' => 'abc', 'nickname' => '測試', 'content' => '目前留言',
            'ip' => '127.0.0.1', 'delete_hash' => 'test']);
        $report = fn () => $comment->abuse_reports()->create(['reason' => '檢舉原因', 'comment_content' => $comment->content]);
        $first = $report();
        $second = $report();
        $queue = route('admin.reported-comments.index');
        $url = route('admin.reported-comments.review', $comment->id);
        $data = ['decision' => 'approved', 'last_report' => $first->id, 'content_hash' => hash('sha256', $comment->content)];
        $this->get($queue)->assertOk()->assertSee('檢舉原因');
        $this->post($url, $data)->assertStatus(409);
        $data['last_report'] = $second->id;
        $this->post($url, $data)->assertRedirect($queue);
        $this->assertTrue(Comment::whereKey($comment->id)->exists());
        $this->assertSame(2, $comment->abuse_reports()->where('resolution', 'approved')->count());
        $this->get($queue)->assertOk()->assertDontSee('檢舉原因');
        $data['last_report'] = $report()->id;
        $data['decision'] = 'deleted';
        $comment->update(['content' => '修改後']);
        $this->post($url, $data)->assertStatus(409);
        $data['content_hash'] = hash('sha256', $comment->content);
        $this->post($url, $data)->assertRedirect($queue);
        $this->assertSoftDeleted($comment);
        $this->get($queue)->assertOk()->assertDontSee('檢舉原因');
    }

    public function test_guest_and_non_admin_cannot_moderate()
    {
        $queue = route('admin.reported-comments.index');
        $review = route('admin.reported-comments.review', 1);
        $this->get($queue)->assertRedirect(route('login'));
        $this->post($review)->assertRedirect(route('login'));
        $this->actingAs(User::factory()->create());
        $this->get($queue)->assertRedirect(route('home'));
        $this->post($review)->assertRedirect(route('home'));
    }
}
