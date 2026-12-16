/*
 * =====================================================================
 * Home.jsx ― ホーム画面（投稿の一覧と絞り込み）
 * =====================================================================
 *
 * 【役割】
 * 見える投稿をカードの形で縦に並べ、星評価・人・市で絞り込めるようにする。
 * 投稿のデータは自分では持たず、親の App.jsx から props で受け取る。
 * 保存・コメント・プロフィール表示などの操作も、App.jsx の関数を呼ぶだけで、
 * Supabaseとのやりとりはここでは行わない。
 *
 * 【ファイルの構成】
 *   1. import
 *   2. 小さな表示部品（Header / Stars / PhotoCarousel）
 *   3. PostCard … 投稿1件分のカード
 *   4. Home     … ホーム画面本体（絞り込みと一覧、通知）
 */

/* ───────────────────────────────────────────────────────────
 * 1. import
 * ─────────────────────────────────────────────────────────── */
import { useEffect, useMemo, useState } from "react";
import "./Home.css";
import LocationMap, {
  ReverseLocationName,
  getCityName,
  getPostPosition,
} from "./LocationMap.jsx";
import { fetchRequests } from "./api";

/* ───────────────────────────────────────────────────────────
 * 2. 小さな表示部品
 * ─────────────────────────────────────────────────────────── */

/* 共通ヘッダー */
function Header({ title, right, onBack }) {
  return (
    <header className="topbar">
      {onBack ? (
        <button className="icon-button back" onClick={onBack}>
          ‹
        </button>
      ) : (
        <div className="header-spacer" />
      )}
      <h1>{title}</h1>
      <div className="header-right">{right}</div>
    </header>
  );
}

/* 星による評価表示（0.5刻み。星の画像5つと数値を並べる） */
function Stars({ value }) {
  const rating = Math.max(
    0,
    Math.min(5, Math.round(Number(value ?? 0) * 2) / 2),
  );

  const starImages = {
    full: "/image/star-full.png",
    half: "/image/star-half.png",
    empty: "/image/star-empty.png",
  };

  return (
    <span className="stars" aria-label={`評価 ${rating}`}>
      {Array.from({ length: 5 }, (_, i) => {
        const remaining = rating - i;
        const type =
          remaining >= 1 ? "full" : remaining >= 0.5 ? "half" : "empty";

        return (
          <img key={i} src={starImages[type]} alt="" className="star-icon" />
        );
      })}

      <span className="star-value">{rating.toFixed(1)}</span>
    </span>
  );
}

/*
 * 写真表示。
 * post.images（配列）があればそれを、なければ post.image（1枚）を使う。
 * 2枚以上のときだけ、枚数表示とドットを出す。スマホではスワイプでも切り替えられる。
 */
function PhotoCarousel({ post }) {
  const photos =
    Array.isArray(post.images) && post.images.length > 0
      ? post.images
      : post.image
        ? [post.image]
        : [];
  const [index, setIndex] = useState(0);
  const [touchStartX, setTouchStartX] = useState(null);

  if (photos.length === 0) return null;

  const current = Math.min(index, photos.length - 1);
  const go = (i) => setIndex(Math.max(0, Math.min(photos.length - 1, i)));

  // スマホのスワイプで前後の写真へ移る（40px以上動かしたとき）
  const handleTouchEnd = (event) => {
    if (touchStartX == null) return;
    const diff = event.changedTouches[0].clientX - touchStartX;
    if (diff <= -40) go(current + 1);
    if (diff >= 40) go(current - 1);
    setTouchStartX(null);
  };

  return (
    <div
      className="post-photo"
      onTouchStart={(event) => setTouchStartX(event.touches[0].clientX)}
      onTouchEnd={handleTouchEnd}
    >
      <div
        className="photo-slider"
        style={{ transform: `translateX(-${current * 100}%)` }}
      >
        {photos.map((src, i) => (
          <img key={i} src={src} alt={post.location || "投稿写真"} />
        ))}
      </div>
      {photos.length > 1 && (
        <>
          <span className="photo-count">
            {current + 1} / {photos.length}
          </span>
          <div className="photo-dots">
            {photos.map((_, i) => (
              <button
                key={i}
                type="button"
                className={i === current ? "active-dot" : ""}
                onClick={() => go(i)}
                aria-label={`${i + 1}枚目の写真`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

/* ───────────────────────────────────────────────────────────
 * 3. PostCard（投稿カード）
 * ─────────────────────────────────────────────────────────── */

/*
 * 投稿1件分のカード
 * 下半分（post-detail）は、状態 activeAction で表示を切り替える。
 *   "photo"   … 何も出さない（初期状態）
 *   "comment" … コメント一覧と入力欄（💬）
 *   "map"     … 場所の地図（📍）
 */
export function PostCard({
  post,
  onSave,
  onComment,
  onDeleteComment,
  onProfile,
  accountName,
  accountId,
  onCommentsOpened,
}) {
  const [activeAction, setActiveAction] = useState("photo");
  const [comment, setComment] = useState("");

  // コメントの「送信」を押したときの処理
  const addComment = (event) => {
    event.preventDefault();
    if (!comment.trim()) return;
    onComment(post.id, comment.trim());
    setComment("");
  };

  // 投稿日。取れない・不正な値のときは空欄にする
  const rawDate = post.createdAt ?? post.created_at;
  const parsedDate = rawDate ? new Date(rawDate) : null;
  const dateLabel =
    parsedDate && !Number.isNaN(parsedDate.getTime())
      ? parsedDate.toLocaleDateString("ja-JP")
      : "";

  return (
    <article className="post-card" id={`post-${post.id}`}>
      {/* ── 上部: 投稿者・投稿日・星評価 ── */}
      <div className="post-author">
        <button className="author-button" onClick={() => onProfile(post)}>
          <span className="avatar">{post.avatar}</span>
          <b>{post.name}</b>
        </button>
        <span className="post-date">{dateLabel}</span>
        <Stars value={post.rating} />
      </div>

      <hr className="post-divider" />

      {/* ── 店名・住所 ── */}
      <div className="post-place">
        <b className="post-shop-name">{post.location}</b>
        {post.address && <span className="post-address">{post.address}</span>}
      </div>

      {/* ── 本文 ── */}
      {post.comment && (
        <div className="post-caption">
          <p className="photo-comment">{post.comment}</p>
        </div>
      )}

      <hr className="post-divider" />

      {/* ── 写真（複数枚対応） ── */}
      <PhotoCarousel post={post} />

      <hr className="post-divider" />

      {/* ── アクションバー: 💬 コメント / 📍 場所 / 📁 保存 ── */}
      <div className="post-actions">
        <button
          className={`post-action-button ${activeAction === "comment" ? "active-action" : ""}`}
          aria-label="コメント"
          onClick={() => {
            if (activeAction !== "comment") onCommentsOpened?.(post.id);
            setActiveAction((current) =>
              current === "comment" ? "photo" : "comment",
            );
          }}
        >
          <span>💬</span>
          <small>コメント {post.comments.length}</small>
        </button>
        <button
          className={`post-action-button ${activeAction === "map" ? "active-action" : ""}`}
          aria-label="場所を確認"
          onClick={() => {
            if (post.googleMapUrl) {
              // 同じタブから開くと、Googleマップから戻ったとき元の画面に戻れる。
              window.location.assign(post.googleMapUrl);
              return;
            }

            const position = getPostPosition(post);
            if (position) {
              window.location.assign(
                `https://www.google.com/maps/search/?api=1&query=${position.latitude},${position.longitude}`,
              );
              return;
            }

            setActiveAction((current) =>
              current === "map" ? "photo" : "map",
            );
          }}
        >
          <span>📍</span>
          <small>場所</small>
        </button>
        <button
          className={`post-action-button ${post.saved ? "saved-action" : ""}`}
          aria-label="保存"
          onClick={() => onSave(post.id)}
        >
          <span className={post.saved ? "saved" : ""}>📁</span>
          <small>保存</small>
        </button>
      </div>

      {/* ── 下部: コメントまたは地図 ── */}
      <div className="post-detail">
        {activeAction === "comment" && (
          <div className="comments-panel">
            {post.comments.map((item, index) => {
              const isMine = item.userId
                ? item.userId === accountId
                : item.name === accountName;
              return (
                <div
                  className={`chat-row ${isMine ? "mine" : "other"}`}
                  key={
                    item.id ||
                    `${item.userId || item.name}-${item.createdAt || index}`
                  }
                >
                  <span className="chat-avatar">{item.name[0]}</span>
                  <div className="chat-bubble">
                    <b>{item.name}</b>
                    <span>{item.text}</span>
                  </div>
                  {isMine && item.id && (
                    <button
                      className="delete-comment-button"
                      onClick={() => {
                        if (window.confirm("このコメントを削除しますか？")) {
                          onDeleteComment(item.id);
                        }
                      }}
                    >
                      🗑️
                    </button>
                  )}
                </div>
              );
            })}
            {post.comments.length === 0 && (
              <p className="no-comments">まだコメントはありません</p>
            )}
            <form className="comment-form" onSubmit={addComment}>
              <input
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder="コメントを書く"
              />
              <button>送信</button>
            </form>
          </div>
        )}

        {activeAction === "map" && (
          <div className="inline-place">
            <b>
              <ReverseLocationName post={post} />
            </b>
            <LocationMap post={post} className="inline-location-map" />
          </div>
        )}
      </div>
    </article>
  );
}

/* ───────────────────────────────────────────────────────────
 * 4. Home（ホーム画面本体）
 * ─────────────────────────────────────────────────────────── */

/*
 *   posts            … 見える投稿の一覧
 *   onCreate         … 「＋ 投稿」ボタンを押したとき
 *   accountName      … 自分の表示名
 *   accountId        … 自分の内部ID（通知の判定に使う）
 *   onOpenFollowRequests … フォロー申請の画面を開く
 *   onOpenFollowing  … フォロー一覧を開く
 */
export default function Home({
  posts,
  onSave,
  onComment,
  onDeleteComment,
  onProfile,
  onCreate,
  accountName,
  accountId,
  onOpenFollowRequests,
  onOpenFollowing,
}) {
  // 絞り込みの選択状態。"all" は「絞り込まない」
  const [ratingFilters, setRatingFilters] = useState([]);
  const [ratingDropdownOpen, setRatingDropdownOpen] = useState(false);
  const [peopleFilter, setPeopleFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  // 投稿IDごとの市区町村名
  const [cityByPost, setCityByPost] = useState({});
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [followRequests, setFollowRequests] = useState([]);

  // ── フォロー申請の既読管理（ユーザーごとに localStorage へ保存） ──
  const readFollowRequestsKey = `moglog_read_follow_requests_${accountId || "guest"}`;
  const [readFollowRequestIds, setReadFollowRequestIds] = useState(() => {
    try {
      return new Set(
        JSON.parse(localStorage.getItem(readFollowRequestsKey) || "[]"),
      );
    } catch {
      return new Set();
    }
  });

  // フォロー申請を10秒ごとに取得する
  useEffect(() => {
    let alive = true;

    const loadFollowRequests = async () => {
      try {
        const requests = await fetchRequests();
        if (alive) setFollowRequests(requests);
      } catch (error) {
        console.log("follow request notification error:", error.message);
      }
    };

    loadFollowRequests();
    const timer = setInterval(loadFollowRequests, 10000);

    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [accountId]);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        setReadFollowRequestIds(
          new Set(JSON.parse(localStorage.getItem(readFollowRequestsKey) || "[]")),
        );
      } catch {
        setReadFollowRequestIds(new Set());
      }
    });
  }, [readFollowRequestsKey]);

  useEffect(() => {
    localStorage.setItem(
      readFollowRequestsKey,
      JSON.stringify([...readFollowRequestIds]),
    );
  }, [readFollowRequestIds, readFollowRequestsKey]);

  // ── コメントの既読管理（ユーザーごとに localStorage へ保存） ──
  const readStorageKey = `moglog_read_comments_v3_${accountId || "guest"}`;
  const [readCommentIds, setReadCommentIds] = useState(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(readStorageKey) || "[]"));
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    queueMicrotask(() => {
      try {
        setReadCommentIds(
          new Set(JSON.parse(localStorage.getItem(readStorageKey) || "[]")),
        );
      } catch {
        setReadCommentIds(new Set());
      }
    });
  }, [readStorageKey]);

  useEffect(() => {
    localStorage.setItem(readStorageKey, JSON.stringify([...readCommentIds]));
  }, [readCommentIds, readStorageKey]);

  // 投稿のコメント欄を開いたとき、他の人のコメントを既読にする
  const markPostCommentsAsRead = (postId) => {
    const target = posts.find((post) => post.id === postId);
    if (!target) return;
    setReadCommentIds((current) => {
      const next = new Set(current);
      target.comments
        .filter((item) => item.userId && item.userId !== accountId)
        .forEach((item) => item.id && next.add(item.id));
      return next;
    });
  };

  const markCommentAsRead = (commentId) => {
    if (!commentId) return;
    setReadCommentIds((current) => {
      if (current.has(commentId)) return current;
      const next = new Set(current);
      next.add(commentId);
      return next;
    });
  };

  // 「人」の選択肢
  const people = useMemo(
    () => ["all", ...new Set(posts.map((post) => post.name))],
    [posts],
  );

  // 各投稿の市区町村名を調べて、cityByPost に入れる
  useEffect(() => {
    let cancelled = false;
    Promise.all(
      posts.map(async (post) => {
        if (post.city) return [post.id, post.city];
        const position = getPostPosition(post);
        const city = position ? await getCityName(position) : "";
        return [post.id, city || "市区町村未設定"];
      }),
    ).then((entries) => {
      if (!cancelled) setCityByPost(Object.fromEntries(entries));
    });
    return () => {
      cancelled = true;
    };
  }, [posts]);

  // 「市」の選択肢
  const locations = useMemo(
    () => [
      "all",
      ...new Set(posts.map((post) => cityByPost[post.id]).filter(Boolean)),
    ],
    [posts, cityByPost],
  );

  // 3つの条件をすべて満たす投稿だけを残す
  const filtered = posts.filter(
    (post) =>
      (ratingFilters.length === 0 ||
        ratingFilters.includes(Number(post.rating))) &&
      (peopleFilter === "all" || post.name === peopleFilter) &&
      (locationFilter === "all" || cityByPost[post.id] === locationFilter),
  );

  // 通知: フォロー申請と、自分が関わる投稿に付いた他の人のコメント
  const notifications = useMemo(() => {
    const commentNotifications = posts
      .filter(
        (post) =>
          post.userId === accountId ||
          post.comments.some((item) => item.userId === accountId),
      )
      .flatMap((post) =>
        post.comments
          .filter((item) => item.userId !== accountId)
          .map((item) => ({
            commentId: item.id,
            postId: post.id,
            commenterName: item.name,
            commentText: item.text,
            createdAt: item.createdAt,
            type: "comment",
          })),
      );

    const followNotifications = followRequests.map((request) => ({
      type: "follow",
      requestId: request.id,
      requesterName: request.name,
    }));

    return [...followNotifications, ...commentNotifications];
  }, [posts, accountId, followRequests]);

  const unreadNotifications = notifications.filter((notification) =>
    notification.type === "follow"
      ? !readFollowRequestIds.has(notification.requestId)
      : notification.commentId && !readCommentIds.has(notification.commentId),
  );

  const formatNotificationTime = (createdAt) => {
    if (!createdAt) return "";
    const date = new Date(createdAt);
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleString("ja-JP", {
      month: "numeric",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  // 通知を押したら、絞り込みを解除してその投稿までスクロールする
  const scrollToPost = (postId, commentId) => {
    markCommentAsRead(commentId);
    setRatingFilters([]);
    setPeopleFilter("all");
    setLocationFilter("all");
    setNotificationsOpen(false);

    // 絞り込み解除で一覧が描き直されるのを待ってからスクロールする
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document.getElementById(`post-${postId}`)?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
      });
    });
  };

  return (
    <main className="home-screen">
      <Header
        title="もぐろぐ"
        right={
          <div className="home-header-actions">
            <button
              className="create-button"
              type="button"
              onClick={() => onOpenFollowing?.()}
            >
              フォロー
            </button>
            <button
              className="create-button notification-button"
              type="button"
              aria-expanded={notificationsOpen}
              onClick={() => setNotificationsOpen((open) => !open)}
            >
              通知
              {unreadNotifications.length > 0 && (
                <span className="notification-badge">
                  {unreadNotifications.length}
                </span>
              )}
            </button>
            <button className="create-button" onClick={onCreate}>
              ＋ 投稿
            </button>

            {notificationsOpen && (
              <div className="notification-panel">
                <b className="notification-title">通知</b>
                {unreadNotifications.length === 0 ? (
                  <p className="notification-empty">未読の通知はありません</p>
                ) : (
                  unreadNotifications.map((notification, index) => (
                    <button
                      className="notification-item"
                      type="button"
                      key={
                        notification.type === "follow"
                          ? `follow-${notification.requestId}`
                          : notification.commentId ||
                            `${notification.postId}-${index}`
                      }
                      onClick={() => {
                        if (notification.type === "follow") {
                          setReadFollowRequestIds((current) => {
                            const next = new Set(current);
                            next.add(notification.requestId);
                            return next;
                          });
                          setNotificationsOpen(false);
                          onOpenFollowRequests?.();
                          return;
                        }
                        scrollToPost(
                          notification.postId,
                          notification.commentId,
                        );
                      }}
                    >
                      {notification.type === "follow" ? (
                        <span>
                          {notification.requesterName}さんからフォロー申請があります！
                        </span>
                      ) : (
                        <span>
                          {notification.commenterName}からコメントされました！
                        </span>
                      )}
                      {notification.type === "comment" &&
                        notification.commentText && (
                          <span className="notification-comment-text">
                            「{notification.commentText}」
                          </span>
                        )}
                      {notification.createdAt && (
                        <small className="notification-time">
                          {formatNotificationTime(notification.createdAt)}
                        </small>
                      )}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        }
      />

      {/* ── 絞り込み欄: 星評価 / 人 / 市 ── */}
      <div className="filters">
        {/* 星評価: 複数選択できる */}
        <div className="rating-filter">
          {/* 選択状態を表示するボタン */}
          <button
            type="button"
            className="rating-filter-button"
            onClick={() => setRatingDropdownOpen((open) => !open)}
            aria-expanded={ratingDropdownOpen}
          >
            ⭐ 星評価：
            {ratingFilters.length === 0
              ? "すべて"
              : [...ratingFilters]
                  .sort((a, b) => b - a)
                  .map((rating) => `${rating}★`)
                  .join("、")}
            <span>▼</span>
          </button>

          {/* ボタンを押すと選択肢を表示 */}
          {ratingDropdownOpen && (
            <div className="rating-dropdown">
              {[5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5, 0].map((rating) => (
                <label key={rating}>
                  <input
                    type="checkbox"
                    checked={ratingFilters.includes(rating)}
                    onChange={() => {
                      if (ratingFilters.includes(rating)) {
                        setRatingFilters(
                          ratingFilters.filter((item) => item !== rating),
                        );
                      } else {
                        setRatingFilters([...ratingFilters, rating]);
                      }
                    }}
                  />
                  {rating}★
                </label>
              ))}

              <button
                type="button"
                className="rating-close-button"
                onClick={() => setRatingDropdownOpen(false)}
              >
                閉じる
              </button>
            </div>
          )}
        </div>

        {/* 人で絞り込み */}
        <select
          value={peopleFilter}
          onChange={(event) => setPeopleFilter(event.target.value)}
          aria-label="人で絞り込み"
        >
          {people.map((person) => (
            <option key={person} value={person}>
              {person === "all" ? "すべての人" : person}
            </option>
          ))}
        </select>

        {/* 市で絞り込み */}
        <select
          value={locationFilter}
          onChange={(event) => setLocationFilter(event.target.value)}
          aria-label="場所で絞り込み"
        >
          {locations.map((location) => (
            <option key={location} value={location}>
              {location === "all" ? "すべての市" : location}
            </option>
          ))}
        </select>
      </div>

      {/* ── 投稿一覧 ── */}
      <div className="feed-grid">
        {filtered.map((post) => (
          <PostCard
            key={post.id}
            post={post}
            onSave={onSave}
            onComment={onComment}
            onDeleteComment={onDeleteComment}
            onProfile={onProfile}
            accountName={accountName}
            accountId={accountId}
            onCommentsOpened={markPostCommentsAsRead}
          />
        ))}
      </div>
    </main>
  );
}