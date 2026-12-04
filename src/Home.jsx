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
 *   2. 小さな表示部品（Header / Stars）
 *   3. PostCard … 投稿1件分のカード
 *   4. Home     … ホーム画面本体（絞り込みと一覧）
 *
 * 【見た目】
 * クラス名のスタイルは Home.css（と共通の Common.css）で決めている。
 */

/* ───────────────────────────────────────────────────────────
 * 1. import
 * ─────────────────────────────────────────────────────────── */
import { useEffect, useMemo, useState } from "react";
import "./Home.css";
// LocationMap … 地図の表示部品
// ReverseLocationName … 座標から住所や場所名を表示する部品
// getCityName … 座標から市区町村名を取る関数
// getPostPosition … 投稿から地図用の座標を取り出す関数
import LocationMap, {
  ReverseLocationName,
  getCityName,
  getPostPosition,
} from "./LocationMap.jsx";

/* ───────────────────────────────────────────────────────────
 * 2. 小さな表示部品
 * ─────────────────────────────────────────────────────────── */

/*
 * 共通ヘッダー: 画面上部にタイトルと、右側のボタン（「＋ 投稿」）を表示する
 *   title  … 中央のタイトル
 *   right  … 右側に置く要素
 *   onBack … 渡すと左に戻るボタンを出す（ホームでは使わない）
 */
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

/* 星表示: 投稿一覧では「⭐️ 4.5」のように、星と数値を1つの評価表示として出す */
function Stars({ value }) {
  return (
    <span className="stars" aria-label={`評価 ${value}`}>
      ⭐️ {value}
    </span>
  );
}

/* ───────────────────────────────────────────────────────────
 * 3. PostCard（投稿カード）
 * ─────────────────────────────────────────────────────────── */

/*
 * 投稿1件分のカード
 *   post        … 表示する投稿
 *   onSave      … 📁を押したとき、投稿IDを渡して呼ぶ（保存状態の切り替え）
 *   onComment   … コメントを送るとき、投稿IDと本文を渡して呼ぶ
 *   onProfile   … 投稿者の名前を押したとき、投稿を渡して呼ぶ（プロフィールを開く）
 *   onMap       … 受け取っているが、このカードでは使っていない（地図はカード内に表示する）
 *   accountName … 自分の表示名。自分のコメントを右側に出すために使う
 *
 * カードの下半分（post-detail）は、状態 activeAction で表示を切り替える。
 *   "photo"   … 投稿の本文（初期状態）
 *   "comment" … コメント一覧と入力欄（💬を押す）
 *   "map"     … 場所の地図（📍を押す）
 * 同じボタンをもう一度押すと、本文の表示に戻る。
 */

// 複数枚の写真を横にスライドして表示する
function PhotoCarousel({ post }) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [touchStartX, setTouchStartX] = useState(null);

  // 複数枚の写真があればそれを使い、なければ従来の写真を使う
  const images = post.images && post.images.length > 0
    ? post.images
    : [post.image];

  // 指が画面に触れたとき
  const handleTouchStart = (event) => {
    setTouchStartX(event.touches[0].clientX);
  };

  // 指が画面から離れたとき
  const handleTouchEnd = (event) => {
    if (touchStartX === null) return;

    const touchEndX = event.changedTouches[0].clientX;
    const difference = touchStartX - touchEndX;

    // 左にスワイプしたとき（次の写真）
    if (difference > 50 && currentIndex < images.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }

    // 右にスワイプしたとき（前の写真）
    if (difference < -50 && currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }

    setTouchStartX(null);
  };

  return (
    <div
      className="post-photo"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* 写真を横に並べる部分 */}
      <div
        className="photo-slider"
        style={{ transform: `translateX(-${currentIndex * 100}%)` }}
      >
        {images.map((image, index) => (
          <img
            key={index}
            src={image}
            alt={post.location || "投稿写真"}
          />
        ))}
      </div>

      {/* 写真の枚数表示 */}
      {images.length > 1 && (
        <span className="photo-count">
          {currentIndex + 1}/{images.length}
        </span>
      )}

      {/* 下部のドット */}
      {images.length > 1 && (
        <div className="photo-dots">
          {images.map((image, index) => (
            <button
              key={index}
              className={currentIndex === index ? "active-dot" : ""}
              onClick={() => setCurrentIndex(index)}
              aria-label={`${index + 1}枚目の写真`}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PostCard({ post, onSave, onComment, onProfile, onMap, accountName }) {
function PostCard({
  post,
  onSave,
  onComment,
  onProfile,
  onMap,
  accountName,
  onCommentsOpened,
}) {
  // console.log("投稿データ:", post);
  // console.log("投稿日:", post.created_at);
  const [expanded, setExpanded] = useState(false); // 本文を全文表示しているか
  const [activeAction, setActiveAction] = useState("photo"); // 今の表示（上の説明）
  const [comment, setComment] = useState(""); // 入力中のコメント

  // コメントの「送信」を押したときの処理
  const addComment = (event) => {
    event.preventEvent?.(); // （存在しないメソッドを安全に呼ぶ形のため、実際には何も起きない）
    // フォーム送信によるページの再読み込みを止める
    event.preventDefault();
    // 空白だけのコメントは送らない
    if (!comment.trim()) return;
    onComment(post.id, comment.trim());
    setComment("");
  };

  const rawDate = post.createdAt ?? post.created_at;
  const parsedDate = rawDate ? new Date(rawDate) : null;
  const dateLabel =
    parsedDate && !Number.isNaN(parsedDate.getTime())
      ? parsedDate.toLocaleDateString("ja-JP")
      : "";

  return (
    <article className="post-card" id={`post-${post.id}`}>
      <div className="post-author">
        {/* 投稿者 */}
        <button className="author-button" onClick={() => onProfile(post)}>
          <span className="avatar">{post.avatar}</span>
          <b>{post.name}</b>
        </button>

        {/* 投稿日 */}
        <span className="post-date">{dateLabel}</span>

        {/* 星評価 */}
        <Stars value={post.rating} />
      </div>

      {/* ── 複数枚の写真 ── */}
      <PhotoCarousel post={post} /> 
      <hr className="post-divider" />

      {/* ── 本文: アイコンと名前の下、写真の上 ── */}

      <div className="post-caption">
        <p className="photo-comment">{post.comment}</p>
      </div>

      {/* ── 写真 ── */}
      <div className="post-photo">
        <hr className="post-divider" />
        <img src={post.image} alt={post.location || "投稿写真"} />
      </div>

      <hr className="post-divider" />

      {/* ── アクションバー: 💬 コメント / 📍 地図 / 📁 保存 ── */}
      <div className="post-actions">
        {/* 💬: コメント欄の表示と非表示を切り替える。数字はコメントの件数 */}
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
          <small>{post.comments.length}</small>
        </button>
        {/* 📍: 地図の表示と非表示を切り替える */}
        <button
          className={`post-action-button ${activeAction === "map" ? "active-action" : ""}`}
          aria-label="場所を確認"
          onClick={() =>
            setActiveAction((current) => (current === "map" ? "photo" : "map"))
          }
        >
          <span>📍</span>
        </button>
        {/* 📁: 保存と保存解除を切り替える。保存済みなら色が付く */}
        <button
          className={`post-action-button ${post.saved ? "saved-action" : ""}`}
          aria-label="保存"
          onClick={() => onSave(post.id)}
        >
          <span className={post.saved ? "saved" : ""}>📁</span>
        </button>
      </div>

      {/* ── 下部: activeAction に応じて、本文・コメント・地図のどれかを表示する ── */}
      <div className="post-detail">
        {/* コメント欄。自分のコメントは右（mine）、他の人のコメントは左（other） */}
        {activeAction === "comment" && (
          <div className="comments-panel">
            {post.comments.map((item, index) => {
              const isMine = item.name === accountName;
              return (
                <div
                  className={`chat-row ${isMine ? "mine" : "other"}`}
                  key={`${item.name}-${index}`}
                >
                  {/* アイコンには、コメントした人の名前の1文字目を出す */}
                  <span className="chat-avatar">{item.name[0]}</span>
                  <div className="chat-bubble">
                    <b>{item.name}</b>
                    <span>{item.text}</span>
                  </div>
                </div>
              );
            })}
            {post.comments.length === 0 && (
              <p className="no-comments">まだコメントはありません</p>
            )}
            {/* コメントの入力欄 */}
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

        {/* 地図。店名（または住所）と、ピンを立てた地図をカードの中に表示する */}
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
 * ホーム画面: 星・人・市で投稿を絞り込み、投稿一覧を表示する
 *   posts       … 見える投稿の一覧（App.jsx が Supabase から読み込んだもの）
 *   onSave など … 操作用の関数。PostCard へそのまま渡す
 *   onCreate    … 「＋ 投稿」ボタンを押したとき、投稿作成画面へ進む
 *   accountName … 自分の表示名
 */
export default function Home({
  posts,
  onSave,
  onComment,
  onProfile,
  onMap,
  onCreate,
  accountName,
  accountId,
}) {
  // 絞り込みの選択状態。"all" は「絞り込まない」
  const [ratingFilter, setRatingFilter] = useState("all");
  const [peopleFilter, setPeopleFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  // 投稿IDごとの市区町村名。例: { "投稿ID": "渋谷区" }
  const [cityByPost, setCityByPost] = useState({});
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const readStorageKey = `moglog_read_comments_v3_${accountId || "guest"}`;
  const [readCommentIds, setReadCommentIds] = useState(() => {
    try {
      return new Set(JSON.parse(localStorage.getItem(readStorageKey) || "[]"));
    } catch {
      return new Set();
    }
  });

  useEffect(() => {
    try {
      setReadCommentIds(
        new Set(JSON.parse(localStorage.getItem(readStorageKey) || "[]")),
      );
    } catch {
      setReadCommentIds(new Set());
    }
  }, [readStorageKey]);

  useEffect(() => {
    localStorage.setItem(readStorageKey, JSON.stringify([...readCommentIds]));
  }, [readCommentIds, readStorageKey]);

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

  // 「人」の選択肢: 投稿に出てくる表示名を重複なしで並べる（先頭は「すべての人」）
  // posts が変わったときだけ作り直す（useMemo）
  const people = useMemo(
    () => ["all", ...new Set(posts.map((post) => post.name))],
    [posts],
  );

  // 各投稿の市区町村名を調べて、cityByPost に入れる
  //   ・投稿にすでに city があれば、それを使う
  //   ・なければ、位置情報の座標から市区町村名を取得する（通信が発生する）
  //   ・座標もなければ「市区町村未設定」にする
  useEffect(() => {
    // 調べている途中で posts が変わったり画面が閉じたりしたとき、古い結果を捨てるための印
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
    // この処理が不要になったとき（再実行や画面を閉じたとき）に呼ばれる後片付け
    return () => {
      cancelled = true;
    };
  }, [posts]);

  // 「市」の選択肢: 調べ終わった市区町村名を重複なしで並べる（先頭は「すべての市」）
  const locations = useMemo(
    () => [
      "all",
      ...new Set(posts.map((post) => cityByPost[post.id]).filter(Boolean)),
    ],
    [posts, cityByPost],
  );

  // 3つの条件をすべて満たす投稿だけを残す（"all" の条件は、常に通過する）
  const filtered = posts.filter(
    (post) =>
      (ratingFilter === "all" || post.rating === Number(ratingFilter)) &&
      (peopleFilter === "all" || post.name === peopleFilter) &&
      (locationFilter === "all" || cityByPost[post.id] === locationFilter),
  );

  // 自分の投稿に付いた、他の人のコメントを通知として表示する
  const notifications = useMemo(
    () =>
      posts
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
            })),
        ),
    [posts, accountId],
  );
  const unreadNotifications = notifications.filter(
    (notification) =>
      notification.commentId && !readCommentIds.has(notification.commentId),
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

  const scrollToPost = (postId, commentId) => {
    markCommentAsRead(commentId);
    setRatingFilter("all");
    setPeopleFilter("all");
    setLocationFilter("all");
    setNotificationsOpen(false);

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
                        notification.commentId ||
                        `${notification.postId}-${index}`
                      }
                      onClick={() =>
                        scrollToPost(
                          notification.postId,
                          notification.commentId,
                        )
                      }
                    >
                      <span>
                        {notification.commenterName}からコメントされました！
                      </span>
                      {notification.commentText && (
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
        {/* 星評価: 5から0まで0.5刻み。「0 ★」の投稿も絞り込める */}
        <select
          value={ratingFilter}
          onChange={(event) => setRatingFilter(event.target.value)}
          aria-label="星評価で絞り込み"
        >
          <option value="all">すべての星</option>
          {[5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5, 1, 0.5, 0].map((rating) => (
            <option key={rating} value={rating}>
              {rating === 0 ? "0 ★" : `${rating} ★`}
            </option>
          ))}
        </select>
        {/* 人: 投稿に出てくる表示名 */}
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
        {/* 市: 投稿の市区町村名 */}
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

      {/* ── 投稿一覧: 絞り込んだ投稿を、カードとして縦に並べる ── */}
      <div className="feed-grid">
        {filtered.map((post) => (
          <PostCard
            key={post.id}
            post={post}
            onSave={onSave}
            onComment={onComment}
            onProfile={onProfile}
            onMap={onMap}
            accountName={accountName}
            onCommentsOpened={markPostCommentsAsRead}
          />
        ))}
      </div>
    </main>
  );
}}
