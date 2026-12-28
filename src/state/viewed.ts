import type { Post } from '@/backend';

// The full-screen photo finds its post in the feed. A photo opened from the
// memories is usually older than the feed goes, so the screen that opens it
// leaves the post here first.
let viewed: Post | null = null;

export function setViewedPost(post: Post): void {
  viewed = post;
}

export function viewedPost(id: string | undefined): Post | null {
  return viewed && viewed.id === id ? viewed : null;
}
