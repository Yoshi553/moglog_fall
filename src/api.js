/*
 * =====================================================================
 * api.js ― 画面（App.jsx / MyPage.jsx など）とSupabase（データベース）の間をつなぐファイル
 * =====================================================================
 *
 * 【役割】
 * 画面側のコードが、Supabaseへの問い合わせ方（テーブル名・列名・絞り込み条件）を
 * 直接知らなくて済むように、データの「取得・追加・更新・削除」をここへまとめている。
 *
 * 【扱うテーブルと保存先】
 *   posts        … 投稿
 *   comments     … 投稿についたコメント
 *   saved_posts  … ユーザーが保存した投稿
 *   follows      … フォロー関係
 *   profiles     … 表示名・好みなどのプロフィール
 *   user_codes   … ユーザーID
 *   Storage      … 投稿写真
 */

import { supabase } from "./supabase";

/* ───────────────────────────────────────────────────────────
 * 1. 共通の道具
 * ─────────────────────────────────────────────────────────── */

const BUCKET = "post-images";

const cleanAddress = (address) => {
  if (!address) return "";
  return address
    .replace(/〒?\d{3}-?\d{4}/g, "")
    .replace(/郵便番号/g, "")
    .replace(/[,、]/g, "")
    .replace(/\s+/g, "")
    .trim();
};

const publicUrl = (path) =>
  supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;

const getMe = async () => {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) throw new Error("not logged in");

  return user;
};

/* ───────────────────────────────────────────────────────────
 * 2. 投稿まわり
 * ─────────────────────────────────────────────────────────── */

const toPost = (row, savedIds) => {
  const a = row.author || {};

  const imageRows = [...(row.post_images || [])].sort(
    (a, b) => a.sort_order - b.sort_order
  );

  const imagePaths =
    imageRows.length > 0
      ? imageRows.map((item) => item.image_path)
      : row.image_path
        ? [row.image_path]
        : [];

  const imageUrls = imagePaths.map((path) => publicUrl(path));

  return {
    id: row.id,
    userId: row.user_id,
    name: a.display_name || "ユーザー",
    avatar: (a.display_name || "も")[0],
    rating: Number(row.rating),

    image: imageUrls[0] || "",
    images: imageUrls,

    imagePath: row.image_path,
    imagePaths: imagePaths,

    location: row.shop_name || "場所未設定",
    address: cleanAddress(row.city),
    city: cleanAddress(row.city),
    googleMapUrl: row.google_map_url || "",
    comment: row.comment || "",

    createdAt: row.created_at,

    comments: [...(row.comments || [])]
      .sort((x, y) => new Date(x.created_at) - new Date(y.created_at))
      .map((c) => ({
        id: c.id,
        userId: c.user_id,
        name: c.commenter?.display_name || "ユーザー",
        text: c.body,
        createdAt: c.created_at,
      })),

    saved: savedIds.has(row.id),

    gps:
      row.latitude != null && row.longitude != null
        ? {
          latitude: row.latitude,
          longitude: row.longitude,
        }
        : null,

    profile: {
      favoriteFoods: a.favorite_foods || "",
      辛さ: a.spicy_pref ?? "未設定",
      甘さ: a.sweet_pref ?? "未設定",
      濃さ: a.strength_pref ?? "未設定",
    },
  };
};

// 投稿一覧を取得する
export async function fetchPosts() {
  const me = await getMe();

  const { data, error } = await supabase
    .from("posts")
    .select(
      `id, user_id, image_path, shop_name, city, google_map_url, latitude, longitude, rating, comment, created_at,
       author:profiles!user_id(display_name, favorite_foods, spicy_pref, sweet_pref, strength_pref),
       comments(id, user_id, body, created_at, commenter:profiles!user_id(display_name)),
       post_images(image_path, sort_order)`
    )
    .order("created_at", { ascending: false });

  if (error) throw error;

  const { data: saves, error: sError } = await supabase
    .from("saved_posts")
    .select("post_id")
    .eq("user_id", me.id);

  if (sError) throw sError;

  const savedIds = new Set(saves.map((s) => s.post_id));

  return data.map((row) => toPost(row, savedIds));
}

// 投稿を作成する
export async function createPostRemote(post) {
  const me = await getMe();

  const images =
    post.images && post.images.length > 0
      ? post.images
      : [post.image];

  const paths = [];

  let createdPostId = null;

  try {
    // ① 写真をStorageにアップロード
    for (let i = 0; i < images.length; i++) {
      const blob = await (await fetch(images[i])).blob();

      const path = `${me.id}/${Date.now()}-${i}.jpg`;

      const { error: upError } = await supabase.storage
        .from(BUCKET)
        .upload(path, blob, { contentType: "image/jpeg" });

      if (upError) throw upError;

      paths.push(path);
    }

    // ② 投稿情報を保存
    const { data: createdPost, error: postError } = await supabase
      .from("posts")
      .insert({
        user_id: me.id,
        image_path: paths[0],
        shop_name:
          post.location && post.location !== "場所未設定"
            ? post.location
            : null,
        city: post.address || post.city || null,
        google_map_url: post.googleMapUrl || null,
        latitude: post.gps?.latitude ?? null,
        longitude: post.gps?.longitude ?? null,
        rating: post.rating,
        comment: post.comment || null,
      })
      .select("id")
      .single();

    if (postError) throw postError;

    createdPostId = createdPost.id;

    // ③ 複数写真の情報を保存
    const imageRows = paths.map((path, index) => ({
      post_id: createdPost.id,
      image_path: path,
      sort_order: index,
    }));

    const { error: imageError } = await supabase
      .from("post_images")
      .insert(imageRows);

    if (imageError) throw imageError;

  } catch (error) {
    // 途中で失敗した場合は投稿を削除
    if (createdPostId) {
      await supabase.from("posts").delete().eq("id", createdPostId);
    }

    // アップロードした写真を削除
    if (paths.length > 0) {
      await supabase.storage.from(BUCKET).remove(paths);
    }

    throw error;
  }
}

// 【投稿編集機能の追加】既存の投稿を更新する
export async function updatePostRemote(post) {
  const me = await getMe();

  // 新しい写真を取得
  const images =
    post.images && post.images.length > 0
      ? post.images
      : [post.image];

  // 更新前の写真の保存先を記録しておく
  const oldPaths =
    post.imagePaths && post.imagePaths.length > 0
      ? post.imagePaths
      : post.imagePath
        ? [post.imagePath]
        : [];

  const newPaths = [];

  try {
    // ① 新しい写真をStorageにアップロード
    for (let i = 0; i < images.length; i++) {
      const blob = await (await fetch(images[i])).blob();
      const path = `${me.id}/${Date.now()}-${i}.jpg`;

      const { error: upError } = await supabase.storage
        .from(BUCKET)
        .upload(path, blob, { contentType: "image/jpeg" });

      if (upError) throw upError;

      newPaths.push(path);
    }

    // ② 投稿情報を更新
    const { error: postError } = await supabase
      .from("posts")
      .update({
        image_path: newPaths[0],
        shop_name:
          post.location && post.location !== "場所未設定"
            ? post.location
            : null,
        city: post.city || null,
        google_map_url: post.googleMapUrl || null,
        latitude: post.gps?.latitude ?? null,
        longitude: post.gps?.longitude ?? null,
        rating: post.rating,
        comment: post.comment || null,
      })
      .eq("id", post.id)
      .eq("user_id", me.id);

    if (postError) throw postError;

    // ③ 古い写真情報を削除
    const { error: deleteError } = await supabase
      .from("post_images")
      .delete()
      .eq("post_id", post.id);

    if (deleteError) throw deleteError;

    // ④ 新しい複数写真の情報を保存
    const imageRows = newPaths.map((path, index) => ({
      post_id: post.id,
      image_path: path,
      sort_order: index,
    }));

    const { error: imageError } = await supabase
      .from("post_images")
      .insert(imageRows);

    if (imageError) throw imageError;

    // ⑤ 更新が成功したら古い写真をStorageから削除
    if (oldPaths.length > 0) {
      const { error: removeError } = await supabase.storage
        .from(BUCKET)
        .remove(oldPaths);

      if (removeError) console.error("古い写真の削除エラー:", removeError);
    }

  } catch (error) {
    // 新しい写真のアップロードに失敗した場合などに備えて削除
    if (newPaths.length > 0) {
      await supabase.storage.from(BUCKET).remove(newPaths);
    }

    throw error;
  }
}


// 投稿を削除する
export async function deletePostRemote(post) {
  const paths =
    post.imagePaths && post.imagePaths.length > 0
      ? post.imagePaths
      : post.imagePath
        ? [post.imagePath]
        : [];

  const { error } = await supabase
    .from("posts")
    .delete()
    .eq("id", post.id);

  if (error) throw error;

  if (paths.length > 0) {
    await supabase.storage.from(BUCKET).remove(paths);
  }
}

/* ───────────────────────────────────────────────────────────
 * 3. 保存・コメント
 * ─────────────────────────────────────────────────────────── */

export async function toggleSaveRemote(postId, nextSaved) {
  const me = await getMe();

  if (nextSaved) {
    const { error } = await supabase
      .from("saved_posts")
      .insert({
        user_id: me.id,
        post_id: postId,
      });

    if (error) throw error;

  } else {
    const { error } = await supabase
      .from("saved_posts")
      .delete()
      .eq("user_id", me.id)
      .eq("post_id", postId);

    if (error) throw error;
  }
}

export async function addCommentRemote(postId, text) {
  const me = await getMe();

  const { data, error } = await supabase
    .from("comments")
    .insert({
      post_id: postId,
      user_id: me.id,
      body: text,
    })
    .select("id, user_id, body, created_at, commenter:profiles!user_id(display_name)")
    .single();

  if (error) throw error;

  return {
    id: data.id,
    userId: data.user_id,
    name: data.commenter?.display_name || "ユーザー",
    text: data.body,
    createdAt: data.created_at,
  };
}

export async function fetchUserCode(userId) {
  const { data, error } = await supabase
    .from("user_codes")
    .select("code")
    .eq("user_id", userId)
    .maybeSingle();

  if (error) {
    console.error("profile user code load error:", error.message);
    return undefined;
  }

  return data?.code;
}

/* ───────────────────────────────────────────────────────────
 * 4. フォロー関係
 * ─────────────────────────────────────────────────────────── */

async function addUserCodes(users) {
  if (users.length === 0) return users;

  const userIds = [...new Set(users.map((user) => user.id))];
  const { data, error } = await supabase
    .from("user_codes")
    .select("user_id, code")
    .in("user_id", userIds);

  if (error) {
    console.error("social user code load error:", error.message);
    return users;
  }

  const codesByUserId = new Map(data.map(({ user_id, code }) => [user_id, code]));

  if (codesByUserId.size !== userIds.length) {
    console.error("social user codes are missing for one or more users");
  }

  return users.map((user) => ({
    ...user,
    userCode: codesByUserId.get(user.id),
  }));
}

export async function fetchFollowing() {
  const me = await getMe();

  const { data, error } = await supabase
    .from("follows")
    .select("followee:profiles!followee_id(id, display_name)")
    .eq("follower_id", me.id)
    .eq("status", "accepted")
    .order("created_at", { ascending: false });

  if (error) throw error;

  return addUserCodes(data.map((r) => ({
    id: r.followee.id,
    name: r.followee.display_name,
  })));
}

// 自分が送信したフォロー申請の一覧（まだ承認されていないもの）
export async function fetchPendingFollowing() {
  const me = await getMe();
  const { data, error } = await supabase
    .from("follows")
    .select("followee:profiles!followee_id(id)")
    .eq("follower_id", me.id)
    .eq("status", "pending");
  if (error) throw error;
  return data.map((r) => r.followee.id);
}

// 自分が投稿したコメントを削除する
export async function deleteCommentRemote(commentId) {
  const me = await getMe();

  const { error } = await supabase
    .from("comments")
    .delete()
    .eq("id", commentId)
    .eq("user_id", me.id);

  if (error) throw error;
}

// 自分をフォローしている人（フォロワー）の一覧（承認済みのみ）
export async function fetchFollowers() {
  const me = await getMe();

  const { data, error } = await supabase
    .from("follows")
    .select("follower:profiles!follower_id(id, display_name)")
    .eq("followee_id", me.id)
    .eq("status", "accepted")
    .order("created_at", { ascending: false });

  if (error) throw error;

  return addUserCodes(data.map((r) => ({
    id: r.follower.id,
    name: r.follower.display_name,
  })));
}

export async function fetchRequests() {
  const me = await getMe();

  const { data, error } = await supabase
    .from("follows")
    .select("follower:profiles!follower_id(id, display_name)")
    .eq("followee_id", me.id)
    .eq("status", "pending")
    .order("created_at", { ascending: false });

  if (error) throw error;

  return data.map((r) => ({
    id: r.follower.id,
    name: r.follower.display_name,
  }));
}

export async function sendFollowRequest(userCode) {
  const me = await getMe();

  const code = userCode.trim().toUpperCase();

  if (!code) return "ユーザーIDを入力してください";

  const { data: found, error } = await supabase.rpc(
    "find_profile_by_code",
    {
      p_code: code,
    }
  );

  if (error) throw error;

  const target = found?.[0];

  if (!target) return "そのユーザーが見つかりません";

  if (target.id === me.id) {
    return "自分自身には申請できません";
  }

  const { error: iError } = await supabase
    .from("follows")
    .insert({
      follower_id: me.id,
      followee_id: target.id,
    });

  if (iError) {
    if (iError.code === "23505") {
      return "すでに申請済み、またはフォロー中です";
    }

    throw iError;
  }

  return `${target.display_name}さんに友達申請を送りました`;
}

// フォロワー一覧からフォローバックの申請を送る
export async function followBackRemote(followeeId) {
  const me = await getMe();
  const { error } = await supabase
    .from("follows")
    .insert({ follower_id: me.id, followee_id: followeeId });
  if (error) {
    if (error.code === "23505") throw new Error("すでに申請済み、またはフォロー中です");
    throw error;
  }
}

// フォローバックの未承認リクエストを取り消す
export async function cancelFollowBackRemote(followeeId) {
  const me = await getMe();
  const { error } = await supabase
    .from("follows")
    .delete()
    .eq("follower_id", me.id)
    .eq("followee_id", followeeId)
    .eq("status", "pending");
  if (error) throw error;
}

// 受け取った申請に返事をする
//   accepted = true  … 許可。status を accepted に更新して、フォローを成立させる
//   accepted = false … 拒否。行を削除する
export async function answerRequestRemote(followerId, accepted) {
  const me = await getMe();

  if (accepted) {
    const { error } = await supabase
      .from("follows")
      .update({ status: "accepted" })
      .eq("follower_id", followerId)
      .eq("followee_id", me.id);

    if (error) throw error;

  } else {
    const { error } = await supabase
      .from("follows")
      .delete()
      .eq("follower_id", followerId)
      .eq("followee_id", me.id);

    if (error) throw error;
  }
}

export async function unfollowRemote(followeeId) {
  const me = await getMe();

  const { error } = await supabase
    .from("follows")
    .delete()
    .eq("follower_id", me.id)
    .eq("followee_id", followeeId);

  if (error) throw error;
}

export async function removeFollowerRemote(followerId) {
  const me = await getMe();

  const { error } = await supabase
    .from("follows")
    .delete()
    .eq("follower_id", followerId)
    .eq("followee_id", me.id);

  if (error) throw error;
}

/* ───────────────────────────────────────────────────────────
 * 5. マイページの人数表示
 * ─────────────────────────────────────────────────────────── */

export async function fetchCounts() {
  const me = await getMe();

  const { data, error } = await supabase
    .from("profile_counts")
    .select("following_count, follower_count")
    .eq("user_id", me.id)
    .single();

  if (error) throw error;

  return {
    following: data.following_count,
    followers: data.follower_count,
  };
}

/* ───────────────────────────────────────────────────────────
 * 6. 通知
 * ─────────────────────────────────────────────────────────── */

export async function fetchNotifications() {
  const me = await getMe();

  const { data, error } = await supabase
    .from("notifications")
    .select("*")
    .eq("user_id", me.id)
    .order("created_at", { ascending: false });

  if (error) {
    console.error("通知取得エラー:", error);
    return [];
  }

  return data;
}

export async function markNotificationRead(notificationId) {
  const me = await getMe();

  const { error } = await supabase
    .from("notifications")
    .update({ read: true })
    .eq("id", notificationId)
    .eq("user_id", me.id);

  if (error) {
    console.error("通知の既読更新エラー:", error);
  }
}
