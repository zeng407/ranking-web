<?php

namespace Tests\Unit;

use App\Models\Element;
use App\Models\Post;
use App\Models\PostPolicy;
use App\Models\PublicPost;
use App\Models\User;
use Tests\TestCase;

class FrontendRestrictedVisibilityTest extends TestCase
{
    public function test_public_feed_keeps_restricted_posts_for_client_side_visibility(): void
    {
        $post = $this->restrictedPost();
        $element = [
            'video_source' => null,
            'type' => 'image',
            'id' => 1,
            'url' => 'https://example.test/restricted-preview.jpg',
            'url2' => 'https://example.test/restricted-large.jpg',
            'title' => 'Restricted preview',
            'previewable' => true,
        ];
        PublicPost::create([
            'post_id' => $post->id,
            'title' => $post->title,
            'description' => $post->description,
            'tags' => '[]',
            'data' => [
                'title' => $post->title,
                'serial' => $post->serial,
                'is_private' => false,
                'is_censored' => true,
                'element1' => $element,
                'element2' => $element,
                'created_at' => $post->created_at->toDateTimeString(),
                'updated_at' => $post->updated_at->toDateTimeString(),
                'play_count' => 0,
                'elements_count' => 2,
            ],
        ]);

        $response = $this->getJson(route('api.public-post.index', ['sort_by' => 'new']));
        $response->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.serial', $post->serial)
            ->assertJsonPath('data.0.is_censored', true)
            ->assertJsonPath('data.0.element1.url', $element['url']);
        $this->assertTrue($response->headers->hasCacheControlDirective('public'));

        $this->mock(\Illuminate\Foundation\Mix::class, function ($mock) {
            $mock->shouldReceive('__invoke')->andReturnUsing(fn ($path) => '/' . ltrim($path, '/'));
        });
        $this->get(route('home', ['sort_by' => 'new']))
            ->assertOk()
            ->assertDontSee('src="' . $element['url'], false)
            ->assertDontSee("background-image: url('" . $element['url'] . "')", false);
    }

    public function test_public_restricted_game_settings_remain_available_without_login(): void
    {
        $post = $this->restrictedPost();
        Element::factory()->image()->hasAttached($post)->create();

        $this->getJson(route('api.game.setting', $post->serial))
            ->assertOk()
            ->assertJsonPath('data.serial', $post->serial)
            ->assertJsonPath('data.is_censored', true);
    }

    private function restrictedPost(): Post
    {
        return Post::factory()->for(User::factory())
            ->has(PostPolicy::factory()->public(), 'post_policy')
            ->create(['is_censored' => true]);
    }
}
