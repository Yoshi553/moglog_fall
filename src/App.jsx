/*
 * =====================================================================
 * App.jsx ― アプリ全体の親コンポーネント（画面の切り替えとデータ管理の中心）
 * =====================================================================
 *
 * 【役割】
 * - ログイン状態（account）と、今どの画面を出すか（screen / tab）を管理する
 * - 投稿一覧（posts）などのデータを、api.js 経由でSupabaseから読み込んで持つ
 * - 子の画面（Home / MyPage）やモーダルへ、データと「操作の関数」を渡す
 *
 * 【ファイルの構成】
 *   1. import
 *   2. 小さな表示部品（Stars / Header）
 *   3. 画面コンポーネント
 *        AuthScreen    … ログイン・新規登録
 *        ProfileSetup  … 好みの設定（初回登録時・編集時）
 *        CreatePost    … 投稿作成
 *   4. モーダル
 *        ProfileModal / MapModal / SavedPostModal
 *   5. App 本体（状態の管理、Supabaseとのやりとり、画面の組み立て）
 *
 * 【画面（screen）の種類】
 *   "auth"   … ログイン画面
 *   "setup"  … 好み設定画面（初回ログイン時／マイページの「編集」から）
 *   "home"   … 通常画面（下のタブ tab で ホーム / マイページ を切り替える）
 *   "create" … 投稿作成画面
 *
 * 【データの流れ】
 *   画面での操作 → App のイベント関数 → api.js → Supabase
 *   Supabase から取った結果 → App の state → 子コンポーネントの表示
 */

/* ───────────────────────────────────────────────────────────
 * 1. import
 * ─────────────────────────────────────────────────────────── */
import { useEffect, useRef, useState } from "react";
// exifr … 写真のメタデータ（撮影位置のGPS情報）を読み取る
import exifr from "exifr";
import "./Common.css";
// 地図表示（LocationMap）、座標から住所名を出す部品、座標から市区町村名を取る関数
import LocationMap, {
  ReverseLocationName,
  getCityName,
  getFullAddress,
} from "./LocationMap.jsx";
// heic-to … iPhoneのHEIC形式の写真を、ブラウザで扱えるJPEGに変換する
import { heicTo } from "heic-to";
import Home, { PostCard } from "./Home.jsx";
import MyPage, { SocialListModal } from "./MyPage.jsx";
import { supabase } from "./supabase";
// 登録・ログインの処理（auth.js）
import { register, login } from "./auth";
// 投稿・保存・コメント・人数取得など、Supabaseとのやりとり（api.js）
import {
  fetchPosts,
  fetchCounts,
  createPostRemote,
  updatePostRemote, // 【投稿編集機能の追加】
  toggleSaveRemote,
  addCommentRemote,
  deleteCommentRemote,
  deletePostRemote,
} from "./api";

/* ───────────────────────────────────────────────────────────
 * 2. 小さな表示部品
 * ─────────────────────────────────────────────────────────── */

/*
 * 画面上部の共通ヘッダー
 *   title  … 中央に出すタイトル
 *   right  … 右側に置く要素（例: 「＋ 投稿」ボタン）
 *   onBack … 渡すと左に戻るボタン「‹」を表示する。なければ空白で位置をそろえる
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

/* ───────────────────────────────────────────────────────────
 * 3. 画面コンポーネント
 * ─────────────────────────────────────────────────────────── */

/*
 * ログインと新規登録を切り替える画面
 *   onLogin … ログインや登録に成功したとき、App に account を渡して呼ぶ
 *
 * mode は "login"（ログイン）か "register"（新規登録）。
 * 新規登録では表示名とパスワードを入力し、ユーザーID（MG-xxxx）は自動で発行される。
 * ログインでは、ユーザーIDとパスワードを入力する。
 */
function AuthScreen({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [userId, setUserId] = useState("");
  const [error, setError] = useState("");

  // 送信ボタンを押したときの処理
  const submit = async (event) => {
    // フォーム送信によるページの再読み込みを止める
    event.preventDefault();
    setError("");

    try {
      if (mode === "register") {
        // 入力チェック（Supabase Auth のパスワードは6文字以上が必要）
        if (!name.trim() || !password.trim())
          return setError("表示名とパスワードを入力してください");
        if (password.length < 6)
          return setError("パスワードは6文字以上にしてください");
        const account = await register(name.trim(), password);
        onLogin(account);
        return;
      }

      const account = await login(userId, password);
      onLogin(account);
    } catch {
      // 失敗の詳細は見せず、モードに合わせた一般的なメッセージにする
      setError(
        mode === "register"
          ? "登録に失敗しました"
          : "ユーザーIDまたはパスワードが違います",
      );
    }
  };

  return (
    <main className="auth-screen">
      <div className="brand-mark">
        <span>もぐ</span>
        <span>ろぐ</span>
      </div>
      <h1 className="brand-name">もぐろぐ</h1>
      <p className="tagline">「ほんとう」を記録しよう</p>
      <form className="auth-card" onSubmit={submit}>
        {/* モードに応じて入力欄を出し分ける */}
        {mode === "register" ? (
          <>
            <label>
              表示名
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="例：はるこ"
              />
            </label>
            <label>
              パスワード
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="好きなパスワード"
              />
            </label>
          </>
        ) : (
          <>
            <label>
              ユーザーID
              <input
                value={userId}
                onChange={(e) => setUserId(e.target.value)}
                placeholder="MG-1234"
              />
            </label>
            <label>
              パスワード
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="パスワード"
              />
            </label>
          </>
        )}
        {error && <p className="form-error">{error}</p>}
        <button className="primary-button" type="submit">
          {mode === "register" ? "はじめる" : "ログイン"}
        </button>
        {/* ログインと新規登録を切り替えるリンク */}
        <button
          className="text-button"
          type="button"
          onClick={() => {
            setMode(mode === "login" ? "register" : "login");
            setError("");
          }}
        >
          {mode === "login" ? "初めての方はこちら" : "すでにアカウントがある方"}
        </button>
      </form>
    </main>
  );
}

/*
 * 好みの設定画面（初回ログイン時と、マイページの「編集」から開いたとき）
 *   account … 現在のユーザー。すでに好みがあれば、その値を初期表示にする
 *   onSave  … 「保存して完了」を押したとき、入力内容を渡して呼ぶ
 *
 * 辛さ・甘さ・濃さは、それぞれ0〜4の5段階で選ぶ。
 *   辛さ・甘さ: 0 苦手 / 1 やや苦手 / 2 普通 / 3 やや好き / 4 好き
 *   濃さ      : 0 薄味 / 1 やや薄 / 2 普通 / 3 やや濃い / 4 濃い味
 */
function ProfileSetup({ account, onSave }) {
  const [foods, setFoods] = useState(account.profile?.favoriteFoods || "");
  // 初期値は、設定済みならその値、初回なら「普通」（濃さは1）
  const [preferences, setPreferences] = useState(
    account.profile
      ? {
        辛さ: account.profile["辛さ"] ?? 2,
        甘さ: account.profile["甘さ"] ?? 2,
        濃さ: account.profile["濃さ"] ?? 1,
      }
      : { 辛さ: 2, 甘さ: 2, 濃さ: 1 },
  );
  const save = () => onSave({ favoriteFoods: foods, ...preferences });

  return (
    <main className="setup-screen">
      <div className="setup-illustration">🍽️</div>
      <h1>あなたの好みは？？</h1>
      <p className="setup-subtitle">
        あなたの投稿が他の人の参考になりやすくなります。
      </p>
      <section className="profile-form">
        <label>
          好きな食べ物 <span>任意</span>
          <input
            value={foods}
            onChange={(e) => setFoods(e.target.value)}
            placeholder="例：ラーメン、カレー"
          />
        </label>
        {/* 辛さ・甘さ・濃さの3項目を、同じ形のボタン列として並べる */}
        {["辛さ", "甘さ", "濃さ"].map((key) => (
          <div className="scale-row" key={key}>
            <b>{key}の好み</b>
            <div
              className={
                key === "濃さ"
                  ? "scale-options strength-options"
                  : "scale-options"
              }
            >
              {(key === "濃さ" ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4]).map(
                (value) => (
                  <button
                    key={value}
                    type="button"
                    className={preferences[key] === value ? "selected" : ""}
                    onClick={() =>
                      setPreferences((old) => ({ ...old, [key]: value }))
                    }
                  >
                    <span>
                      {key === "濃さ"
                        ? ["薄味", "やや薄", "普通", "やや濃い", "濃い味"][
                        value
                        ]
                        : ["苦手", "やや苦手", "普通", "やや好き", "好き"][
                        value
                        ]}
                    </span>
                  </button>
                ),
              )}
            </div>
          </div>
        ))}
        <button className="primary-button" onClick={save}>
          保存して完了
        </button>
      </section>
    </main>
  );
}

/*
 * 投稿作成画面
 *   account  … 現在のユーザー
 *   onCancel … 戻るボタン。ホームへ戻る
 *   onCreate … 「投稿する」を押したとき、投稿内容を渡して呼ぶ
 *
 * 写真を選ぶと、次の順に処理する。
 *   ① 写真のGPS情報を読み取り、あれば地図にピンを置く（なければ地図をタップして設定）
 *   ② HEIC形式ならJPEGに変換する
 *   ③ 最大1200pxに縮小し、JPEGに圧縮して画面に表示する
 */

// initialPost：編集対象の投稿情報。新規投稿の場合は null
function CreatePost({
  account,
  onCancel,
  onCreate,
  initialPost = null,
  initialGoogleMapUrl = "",
}) {

  // 【投稿編集機能の追加】
  // 編集対象の投稿情報があれば編集モードと判断する
  const isEditing = Boolean(initialPost);

  // 【投稿編集機能の追加】
  // 編集時は既存の写真を表示し、新規投稿時は空の配列にする
  const [images, setImages] = useState(
    initialPost?.images?.length
      ? initialPost.images
      : initialPost?.image
        ? [initialPost.image]
        : [],
  );
  const [saving, setSaving] = useState(false);
  const [previewIndex, setPreviewIndex] = useState(0); // プレビュー中の写真番号
  const [location, setLocation] = useState(initialPost?.location || ""); // 店名
  const [address, setAddress] = useState(initialPost?.address || ""); // 住所
  const [googleMapUrl, setGoogleMapUrl] = useState(initialPost?.googleMapUrl || initialGoogleMapUrl); // Googleマップ共有URL
  const [city, setCity] = useState(initialPost?.city || ""); // 市区町村
  const [rating, setRating] = useState(initialPost?.rating || 0); // 星評価（0〜5、0.5刻み）
  const [comment, setComment] = useState(initialPost?.comment || ""); // コメント
  const [gps, setGps] = useState(initialPost?.gps || null); // 位置情報 { latitude, longitude }
  const [pin, setPin] = useState(initialPost?.pin || null); // 地図上のピンの位置
  const [locationStatus, setLocationStatus] =
    useState("写真を選ぶと位置情報を確認できます");
  const [cropPositions, setCropPositions] = useState(() =>
    images.map(() => ({ x: 50, y: 50, scale: 1 })),
  ); // 各写真の切り抜き位置 { x, y, scale }
  const [cropDrag, setCropDrag] = useState(null); // ドラッグ開始位置と切り抜き位置
  const activePointers = useRef(new Map());
  const pinchStartDistance = useRef(null);
  const pinchStartScale = useRef(1);

  // 地図をタップ／ピンをドラッグしたときに、位置と市区町村を更新する
  const selectPosition = async (position) => {
    setPin(position);
    setGps(position);
    setLocationStatus(
      "位置情報が設定されています。ピンをドラッグして調整できます。",
    );
    const [fullAddress, cityName] = await Promise.all([
      getFullAddress(position),
      getCityName(position),
    ]);
    if (fullAddress) setAddress(fullAddress);
    setCity(cityName);
  };

  // 写真が選ばれたときの処理
  // replaceIndex が数字なら、その番号の写真を差し替える。null なら末尾に追加する
  const chooseImage = async (event, replaceIndex = null) => {
    const input = event.target; // await のあとでも使えるよう、最初に取っておく
    const files = Array.from(input.files);
    if (files.length === 0) return;

    // GPSの住所検索を待たずに、写真の変換とプレビュー表示を進める
    const updatePhotoLocation = async () => {
      try {
        const position = await exifr.gps(files[0]);

        if (position?.latitude != null && position?.longitude != null) {
          const photoPosition = {
            latitude: position.latitude,
            longitude: position.longitude,
          };

          setGps(photoPosition);
          setPin(photoPosition);

          const [fullAddress, cityName] = await Promise.all([
            getFullAddress(photoPosition),
            getCityName(photoPosition),
          ]);
          setCity(cityName);
          if (!googleMapUrl.trim()) {
            if (fullAddress) setAddress(fullAddress);
            setLocationStatus(
              "写真から位置情報を取得しました。ピンをドラッグして調整できます。",
            );
          }
        } else {
          setGps(null);
          setPin(null);
          setCity("");

          if (!googleMapUrl.trim()) {
            setAddress("");
            setLocationStatus(
              "この写真には位置情報がありません。地図をタップしてピンを設定できます。",
            );
          }
        }
      } catch {
        setGps(null);
        setPin(null);
        setCity("");

        if (!googleMapUrl.trim()) {
          setAddress("");
          setLocationStatus(
            "位置情報を読み取れませんでした。地図をタップしてピンを設定できます。",
          );
        }
      }
    };
    void updatePhotoLocation();

    // 圧縮した写真を一時的に保存する配列
    const compressedImages = [];

    // ② 選択された写真を1枚ずつ処理する
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];

        let uploadFile = file;

        // HEIC / HEIF形式かどうかを判定する
        const isHeic =
          /\.hei(c|f)$/i.test(file.name) ||
          file.type === "image/heic" ||
          file.type === "image/heif";

        // HEICをJPEGに変換
        if (isHeic) {
          try {
            uploadFile = await heicTo({
              blob: file,
              type: "image/jpeg",
              quality: 0.92,
            });
          } catch (error) {
            console.error("HEIC image conversion failed:", error);
            input.value = "";
            alert(
              "HEIC写真をJPEGに変換できませんでした。JPEG形式でアップロードしてください。",
            );
            return;
          }
        }

        // ③ 写真を読み込んで、最大1200pxに縮小・JPEG圧縮する
        const compressedImage = await new Promise((resolve, reject) => {
          const reader = new FileReader();

          reader.onload = () => {
            const img = new Image();

            img.onload = () => {
              const canvas = document.createElement("canvas");

              const maxSize = 1200;
              const scale = Math.min(
                1,
                maxSize / Math.max(img.width, img.height),
              );

              canvas.width = img.width * scale;
              canvas.height = img.height * scale;

              const ctx = canvas.getContext("2d");
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

              resolve(canvas.toDataURL("image/jpeg", 0.7));
            };

            img.onerror = () => reject(new Error("Image decoding failed"));
            img.src = reader.result;
          };

          reader.onerror = () => reject(new Error("File reading failed"));

          reader.readAsDataURL(uploadFile);
        });

        compressedImages.push(compressedImage);
      }
    } catch (error) {
      console.error("Image upload preview failed:", error);
      input.value = "";
      alert("写真を読み込めませんでした。別の画像形式でお試しください。");
      return;
    }

    // ④ すべての写真を画面に反映する
    if (replaceIndex != null) {
      // 差し替え: プレビュー中の1枚を、選んだ写真で置き換える
      setImages((prev) => [
        ...prev.slice(0, replaceIndex),
        ...compressedImages,
        ...prev.slice(replaceIndex + 1),
      ]);
      setCropPositions((prev) => [
        ...prev.slice(0, replaceIndex),
        ...compressedImages.map(() => ({ x: 50, y: 50, scale: 1 })),
        ...prev.slice(replaceIndex + 1),
      ]);
    } else {
      // 追加: 末尾に足す
      setImages((prev) => prev.concat(compressedImages));
      setCropPositions((prev) =>
        prev.concat(compressedImages.map(() => ({ x: 50, y: 50, scale: 1 }))),
      );
      setPreviewIndex(images.length); // 追加した最初の写真を表示する
    }

    input.value = ""; // 同じ写真を続けて選べるようにする
  };

  // 「投稿する」を押したときの処理。写真がなければ何もしない
  // 渡した内容を、App の createPost が受け取ってSupabaseへ保存する
  // 「投稿する」を押したときの処理

  const previewCount = images.length;
  const currentPreview =
    previewCount > 0 ? Math.min(previewIndex, previewCount - 1) : 0;

  // 選択した写真を1枚削除する
  const deleteImage = (index) => {
    // 指定した写真を配列から取り除く
    setImages((prevImages) => prevImages.filter((_, i) => i !== index));

    // 削除した写真に対応するトリミング位置も取り除く
    setCropPositions((prevPositions) =>
      prevPositions.filter((_, i) => i !== index),
    );

    // 表示する写真の番号を調整する
    setPreviewIndex((prevIndex) => {
      if (index < prevIndex) {
        return prevIndex - 1;
      }

      if (index === prevIndex && prevIndex > 0) {
        return prevIndex - 1;
      }

      return prevIndex;
    });
  }; // 「投稿する」を押したときの処理


  // 投稿する処理（選択した切り抜き位置で写真を実際にトリミングする）
  const submit = async () => {
    if (images.length === 0) {
      alert("写真を選択してください。");
      return;
    }
    if (rating <= 0) {
      alert("星評価を選択してください。");
      return;
    }
    if (!location.trim()) {
      alert("店名を入力してください。");
      return;
    }

    setSaving(true);
    try {
      const croppedImages = await Promise.all(
        images.map((image, index) =>
          cropPostImage(
            image,
            cropPositions[index] || { x: 50, y: 50, scale: 1 },
          ),
        ),
      );

      // 【投稿編集機能の追加】
      // 編集時は元の投稿情報を引き継ぎ、変更した内容だけを上書きする
      await onCreate({
        ...(initialPost || {}),

        // 編集時は元の投稿IDを維持する
        // 新規投稿の場合だけ新しいIDを発行する
        id: initialPost?.id || `p-${Date.now()}`,

        // 【投稿編集機能の追加】
        // 元の投稿者情報を引き継ぐ
        userId: initialPost?.userId || account.userId,
        name: initialPost?.name || account.name,
        avatar: initialPost?.avatar || account.name[0] || "も",

        // 投稿内容
        rating,
        image: croppedImages[0],
        images: croppedImages,
        location: location.trim(),
        address: address.trim(),
        city,
        googleMapUrl: googleMapUrl.trim(),
        comment,
        gps,
        pin,

        // 新規投稿時のみ初期値を設定する
        comments: initialPost?.comments || [],
        saved: initialPost?.saved || false,
      });
    } catch (error) {
      console.error("Error updating post:", error);
      alert("保存に失敗しました");
    } finally {
      setSaving(false);
    }
  };
  // 写真の位置調整と拡大縮小
  const handleCropPointerDown = (event, index) => {
    event.currentTarget.setPointerCapture?.(event.pointerId);
    activePointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    if (activePointers.current.size === 2) {
      const points = [...activePointers.current.values()];
      pinchStartDistance.current = Math.hypot(
        points[1].x - points[0].x,
        points[1].y - points[0].y,
      );
      pinchStartScale.current = cropPositions[index]?.scale || 1;
    } else {
      setCropDrag({
        index,
        startClientX: event.clientX,
        startClientY: event.clientY,
        startPosition: {
          ...(cropPositions[index] || { x: 50, y: 50, scale: 1 }),
        },
      });
    }
  };

  const handleCropPointerMove = (event) => {
    if (!activePointers.current.has(event.pointerId)) return;
    activePointers.current.set(event.pointerId, {
      x: event.clientX,
      y: event.clientY,
    });

    if (activePointers.current.size === 2) {
      const points = [...activePointers.current.values()];
      const distance = Math.hypot(
        points[1].x - points[0].x,
        points[1].y - points[0].y,
      );
      const index = cropDrag?.index ?? previewIndex;
      if (pinchStartDistance.current) {
        const nextScale = Math.max(
          1,
          Math.min(
            3,
            pinchStartScale.current * (distance / pinchStartDistance.current),
          ),
        );
        setCropPositions((prev) =>
          prev.map((position, i) =>
            i === index ? { ...position, scale: nextScale } : position,
          ),
        );
      }
      return;
    }

    if (!cropDrag) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const dx = event.clientX - cropDrag.startClientX;
    const dy = event.clientY - cropDrag.startClientY;
    setCropPositions((prev) =>
      prev.map((position, index) =>
        index === cropDrag.index
          ? {
            ...position,
            x: Math.max(
              0,
              Math.min(
                100,
                cropDrag.startPosition.x - (dx / rect.width) * 100,
              ),
            ),
            y: Math.max(
              0,
              Math.min(
                100,
                cropDrag.startPosition.y - (dy / rect.height) * 100,
              ),
            ),
          }
          : position,
      ),
    );
  };

  const handleCropPointerUp = (event) => {
    activePointers.current.delete(event.pointerId);
    event.currentTarget.releasePointerCapture?.(event.pointerId);
    if (activePointers.current.size < 2) pinchStartDistance.current = null;
    if (activePointers.current.size === 0) setCropDrag(null);
  };

  // マウスホイールでの拡大縮小
  const handleCropWheel = (event, index) => {
    event.preventDefault();
    const delta = event.deltaY > 0 ? -0.1 : 0.1;
    setCropPositions((prev) =>
      prev.map((position, i) =>
        i === index
          ? {
            ...position,
            scale: Math.max(1, Math.min(3, (position.scale || 1) + delta)),
          }
          : position,
      ),
    );
  };

  // GoogleマップURLが変更されたときの処理
  // GoogleマップURLが変更されたときの処理
  // GoogleマップURLが変更されたときの処理
  const handleGoogleMapUrlChange = async (event) => {
    const url = event.target.value;
    setGoogleMapUrl(url);

    if (!url.trim()) {
      setGps(null);
      setPin(null);
      setLocationStatus("写真を選ぶと位置情報を確認できます");
      return;
    }

    let resolvedUrl = url.trim();
    let edgeResult = null;

    try {
      const { data, error } = await supabase.functions.invoke("resolve-google-map", {
        body: { url: resolvedUrl },
      });
      if (!error && data) edgeResult = data;
      if (edgeResult?.resolvedUrl) resolvedUrl = edgeResult.resolvedUrl;
    } catch {
      // Edge Functionの呼び出しに失敗してもブラウザ側の解析を続ける
    }

    if (!edgeResult) {
      try {
        const response = await fetch(resolvedUrl, { redirect: "follow" });
        if (response?.url) resolvedUrl = response.url;
      } catch {
        // 短縮URLの解決が失敗しても入力されたURLの解析を続ける
      }
    }

    const parsed = parseGoogleMapsUrl(resolvedUrl) || parseGoogleMapsUrl(url);

    if (!parsed && !edgeResult) {
      setLocationStatus("Googleマップの共有URLとして認識できませんでした。");
      return;
    }

    const safeParsed = parsed || {};

    // タイトルの余分なサフィックス（「 - Google 検索」「 - Google マップ」など）を除去
    const cleanPlaceName = (str) => {
      const value = (str || "")
        .replace(/\s*[-–—|｜]\s*Google\s*(検索|マップ|Maps).*$/i, "")
        .replace(/\u3000/g, " ")
        .trim();

      const split = splitNameAndAddress(value);
      return split.name || (split.address ? "" : value);
    };

    let rawName = cleanPlaceName(edgeResult?.name || safeParsed.name || "");
    let rawAddress = (edgeResult?.address || safeParsed.addressText || "").trim();

    // 店名候補や住所候補に完全な文字列が混ざっている場合も再分離する
    const rawNameSplit = splitNameAndAddress(
      edgeResult?.name || safeParsed.name || ""
    );
    if (rawNameSplit.name) rawName = rawNameSplit.name;
    if (!rawAddress && rawNameSplit.address) rawAddress = rawNameSplit.address;

    // 店名と住所が逆転していた場合の補正
    if (looksLikeAddress(rawName) && !rawAddress) {
      rawAddress = rawName;
      rawName = "";
    } else if (rawAddress && !looksLikeAddress(rawAddress) && !rawName) {
      rawName = rawAddress;
      rawAddress = "";
    }

    if (rawName) setLocation(rawName);
    if (rawAddress) setAddress(rawAddress);

    // 座標（GPS）の取得
    let nextGps = safeParsed.gps || null;
    if (edgeResult?.latitude != null && edgeResult?.longitude != null) {
      nextGps = {
        latitude: Number(edgeResult.latitude),
        longitude: Number(edgeResult.longitude),
      };
    }

    // 座標がまだ取れていない場合、住所または店名からジオコーディングで座標・住所を検索する
    if (!nextGps && (rawAddress || rawName)) {
      const searchCandidates = [
        rawAddress,
        rawName,
        // スペース区切りの場合、前半（店名・施設名）だけでも試す
        rawName.split(/[\s ]+/)[0],
      ].filter((q, idx, arr) => q && q.length >= 2 && arr.indexOf(q) === idx);

      for (const query of searchCandidates) {
        try {
          // 1. 国土地理院の住所検索API（日本の住所・施設名に非常に強い）
          const gsiRes = await fetch(
            `https://msearch.gsi.go.jp/address-search/AddressSearch?q=${encodeURIComponent(query)}`
          );
          if (gsiRes.ok) {
            const gsiData = await gsiRes.json();
            const coords = gsiData?.[0]?.geometry?.coordinates;
            if (Array.isArray(coords) && coords.length >= 2) {
              // 国土地理院APIは [経度, 緯度] の順で返す
              nextGps = {
                latitude: Number(coords[1]),
                longitude: Number(coords[0]),
              };
              if (!rawAddress && gsiData[0]?.properties?.title) {
                rawAddress = gsiData[0].properties.title;
                setAddress(rawAddress);
              }
              break;
            }
          }
        } catch {
          // 次の検索手段へ
        }

        try {
          // 2. OpenStreetMap Nominatim 検索
          const geoRes = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&countrycodes=jp&limit=1`,
            { headers: { "Accept-Language": "ja" } }
          );
          if (geoRes.ok) {
            const geoData = await geoRes.json();
            if (geoData?.[0]?.lat && geoData?.[0]?.lon) {
              nextGps = {
                latitude: Number(geoData[0].lat),
                longitude: Number(geoData[0].lon),
              };
              break;
            }
          }
        } catch {
          // 次の候補へ
        }
      }
    }

    if (nextGps) {
      setGps(nextGps);
      setPin(nextGps);
      setLocationStatus("Googleマップの共有URLから位置情報を取得しました。");

      const [fullAddress, cityName] = await Promise.all([
        getFullAddress(nextGps),
        getCityName(nextGps),
      ]);
      if (fullAddress && (!rawAddress || fullAddress.length > rawAddress.length)) {
        setAddress(fullAddress);
      }
      if (cityName) setCity(cityName);
    } else if (rawAddress) {
      setLocationStatus("Googleマップの共有URLから住所を取得しました。");
    } else if (rawName) {
      setLocationStatus("店名を取得しました。住所とピン位置は必要に応じて調整してください。");
    }
  };

  useEffect(() => {
    if (!initialGoogleMapUrl || initialPost) return undefined;

    // URL解析は初期描画の後に開始し、入力値を同期的に変更しない。
    const timer = window.setTimeout(() => {
      void handleGoogleMapUrlChange({ target: { value: initialGoogleMapUrl } });
    }, 0);

    return () => window.clearTimeout(timer);
  }, [initialGoogleMapUrl, initialPost]);

  return (
    <main className="create-screen">
      {/* 【投稿編集機能の追加】編集時と新規投稿時でタイトルを切り替える */}
      <Header
        title={isEditing ? "投稿内容の編集" : "投稿作成"}
        onBack={onCancel}
      />
      <section className="create-form">
        {/* 写真の選択。0枚のときは「写真を選ぶ」の枠を1つだけ、選んだあとはスライダーを出す */}
        {images.length === 0 ? (
          <label className="photo-picker photo-picker-empty required-photo">
            <span>📷</span>
            <b>写真を選ぶ（必須・複数選択可能）</b>
            <input
              type="file"
              accept="image/*,.heic,.heif"
              multiple
              onChange={chooseImage}
            />
          </label>
        ) : (
          <div className="photo-picker required-photo">
            <div className="image-slider">
              {images.map((image, index) => (
                <div
                  className={`image-crop-container ${index === previewIndex ? "active" : ""
                    }`}
                  key={index}
                >
                  <img
                    src={image}
                    alt={`選択した写真${index + 1}`}
                    className={`slider-image ${index === previewIndex ? "active" : ""
                      }`}
                    style={{
                      objectPosition: `${cropPositions[index]?.x}% ${cropPositions[index]?.y}%`,
                      transform: `scale(${cropPositions[index]?.scale || 1})`,
                      transformOrigin: `${cropPositions[index]?.x || 50}% ${cropPositions[index]?.y || 50}%`,
                    }}
                  />
                  {index === previewIndex && (
                    <div
                      className="crop-overlay"
                      onPointerDown={(event) =>
                        handleCropPointerDown(event, index)
                      }
                      onPointerMove={handleCropPointerMove}
                      onPointerUp={handleCropPointerUp}
                      onPointerCancel={handleCropPointerUp}
                      onWheel={(event) => handleCropWheel(event, index)}
                      title="ドラッグして範囲を調整、ピンチまたはホイールで拡大縮小"
                    ></div>
                  )}
                </div>
              ))}

              <button
                type="button"
                onClick={() => deleteImage(currentPreview)}
                style={{
                  position: "absolute",
                  top: "10px",
                  right: "10px",
                  zIndex: 10,
                  width: "32px",
                  height: "32px",
                  borderRadius: "50%",
                  border: "none",
                  background: "rgba(0, 0, 0, 0.7)",
                  color: "white",
                  fontSize: "22px",
                  cursor: "pointer",
                }}
                aria-label="この写真を削除"
              >
                ×
              </button>
            </div>
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  className="slider-arrow slider-arrow-prev"
                  onClick={() =>
                    setPreviewIndex((prev) => Math.max(prev - 1, 0))
                  }
                  aria-label="前の写真"
                  disabled={previewIndex === 0}
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="slider-arrow slider-arrow-next"
                  onClick={() =>
                    setPreviewIndex((prev) =>
                      Math.min(prev + 1, images.length - 1),
                    )
                  }
                  aria-label="次の写真"
                  disabled={previewIndex === images.length - 1}
                >
                  ›
                </button>
                <div className="slider-indicator">
                  {previewIndex + 1} / {images.length}
                </div>
                <div className="slider-dots">
                  {images.map((_, index) => (
                    <button
                      type="button"
                      key={index}
                      className={index === previewIndex ? "active" : ""}
                      onClick={() => setPreviewIndex(index)}
                      aria-label={`${index + 1}枚目の写真`}
                    />
                  ))}
                </div>
              </>
            )}
            <label className="add-photos-button">
              ＋ 写真を追加
              <input
                type="file"
                accept="image/*,.heic,.heif"
                multiple
                onChange={chooseImage}
              />
            </label>
            <label className="replace-photo-button">
              ⟳ この写真を差し替え
              <input
                type="file"
                accept="image/*,.heic,.heif"
                onChange={(event) => chooseImage(event, currentPreview)}
              />
            </label>
          </div>
        )}
        <div className="rating-picker required-rating">
          <b>星評価（必須）</b>
          <p>0〜5まで0.5刻みで選択</p>
          <div className="rating-line" aria-label="評価を0から5まで0.5刻みで選択">
            {[0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5].map((n) => (
              <button
                type="button"
                key={n}
                className={`rating-dot ${n % 1 === 0 ? "integer" : "half"} ${n <= rating ? "selected" : ""}`}
                onClick={() => setRating(n)}
                aria-label={`${n}`}
              >
                <span />
              </button>
            ))}
          </div>
          <div className="rating-scale">
            <span></span>
            <strong>⭐️{rating} / 5</strong>
            <span></span>
          </div>
        </div>
        <label>
          Googleマップの共有URL（任意）
          <input
            type="url"
            value={googleMapUrl}
            onChange={handleGoogleMapUrlChange}
            placeholder="https://maps.google.com/..."
            className="optional-field"
          />
        </label>
        <label>
          店名（必須）
          <input
            className="required-field"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            placeholder="例：くら寿司"
            required
          />
        </label>
        <label>
          住所（任意）
          <input
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="日本東京都〇〇市〇〇町〇〇番地"
            className="optional-field"
          />
        </label>
        <label>
          コメント（任意）
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows="5"
            placeholder="みんなに感想を伝えましょう。"
            className="optional-field"
          />
        </label>
        <div className="location-picker">
          <b>位置情報マップ</b>
          <p className="location-message">{locationStatus}</p>
          {gps && (
            <>
              <small className="gps-coordinate">
                緯度 {gps.latitude.toFixed(6)} / 経度 {gps.longitude.toFixed(6)}
              </small>
              <small className="reverse-address">
                <ReverseLocationName
                  post={{ location, gps }}
                  position={pin}
                  fallback="住所を取得中..."
                />
              </small>
            </>
          )}
          <div
            className="leaflet-location-map"
            aria-label="地図上のピン。タップまたはドラッグで位置を変更できます"
          >
            <LocationMap
              position={pin}
              editable
              onPositionChange={selectPosition}
              className="create-location-map"
            />
          </div>
        </div>
        {/* 下部の切り替えボタン */}
        <div className="create-buttons">
          <button className="create-cancel-button" onClick={onCancel}>
            キャンセル
          </button>
          <button
            className="create-submit-button"
            onClick={submit}
            disabled={saving}
          >
            {saving ? "保存中…" : isEditing ? "変更を保存" : "投稿する"}
          </button>
        </div>
      </section>
      {/* 保存中の暗い膜とローディング */}
      {
        saving && (
          <div className="saving-overlay">
            <div className="saving-spinner" />
            <p>{isEditing ? "保存しています…" : "投稿しています…"}</p>
          </div>
        )
      }
    </main >
  );
}

/* ───────────────────────────────────────────────────────────
 * 4. モーダル（画面の上に重ねて表示する小窓）
 *    どれも、外側の暗い部分（overlay）を押すと閉じる。
 *    中身を押したときに閉じないよう、stopPropagation で伝わりを止めている。
 * ─────────────────────────────────────────────────────────── */

/*
 * 投稿者のプロフィール詳細（ホームで投稿者の名前を押すと開く）
 *   post … 押された投稿。post.profile に、投稿者の好みが入っている
 * ユーザーID（MG-xxxx）は他人に見せないので、表示しない。
 */
function ProfileModal({ post, posts, onClose, onOpenPost }) {
  // プロフィールがない場合の仮の表示内容
  const profile = post.profile || {
    favoriteFoods: "ラーメン・スイーツ",
    辛さ: 2,
    甘さ: 3,
    濃さ: 1,
  };
  // この人が投稿したものだけを取り出す
  const userPosts = posts.filter((item) => item.userId === post.userId);
  // 数値（0〜4）を言葉に変えるための一覧
  const preferenceLabels = {
    辛さ: ["苦手", "やや苦手", "普通", "やや好き", "好き"],
    甘さ: ["苦手", "やや苦手", "普通", "やや好き", "好き"],
    濃さ: ["薄味", "やや薄味", "普通", "やや濃い味", "濃い味"],
  };
  return (
    <div className="overlay" onClick={onClose}>
      <section className="profile-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>
          ×
        </button>
        <span className="large-avatar">{post.avatar}</span>
        <h2>{post.name}</h2>
        <h3>好きな食べ物</h3>
        <p>{profile.favoriteFoods || "未設定"}</p>
        {/* 辛さ・甘さ・濃さを横3列で表示（CSSの .profile-preference-grid） */}
        <div className="profile-preference-grid">
          {["辛さ", "甘さ", "濃さ"].map((key) => (
            <div key={key}>
              <b>{key}</b>
              <span>{preferenceLabels[key][profile[key] ?? 2]}</span>
            </div>
          ))}
        </div>
        {/* この人の投稿写真 */}
        <h3>投稿した写真</h3>
        <div className="profile-post-photos">
          {userPosts.length === 0 ? (
            <p>まだ投稿はありません</p>
          ) : (
            userPosts.map((item) => {
              const photos =
                item.images && item.images.length > 0
                  ? item.images
                  : [item.image];

              return photos.map((photo, index) => (
                <img
                  key={`${item.id}-${index}`}
                  src={photo}
                  alt="投稿写真"
                  onClick={() => onOpenPost({ ...item, image: photo })}
                  style={{ cursor: "pointer" }}
                />
              ));
            })
          )}
        </div>
      </section>
    </div>
  );
}

/* 投稿の場所を大きな地図で表示するモーダル（店名や住所をタイトルに出す） */
function MapModal({ post, onClose }) {
  return (
    <div className="overlay" onClick={onClose}>
      <section className="map-modal" onClick={(e) => e.stopPropagation()}>
        <button className="modal-close" onClick={onClose}>
          ×
        </button>
        <h2>
          <ReverseLocationName post={post} />
        </h2>
        <LocationMap post={post} className="big-location-map" />
      </section>
    </div>
  );
}

/*
 * 投稿の詳細モーダル（マイページで、保存した投稿／自分の投稿を押すと開く）
 *   post        … 表示する投稿
 *   onComment   … コメントを送るときに呼ぶ
 *   accountName … 自分の表示名。自分のコメントを右側に表示するために使う
 *   onSave      … 保存ボタンを押したときに呼ぶ
 *
 * 下の3つのボタンで、表示内容を切り替える。
 *   💬 … コメント一覧と入力欄 / 📍 … 地図 / 📁 … 保存・保存解除
 *   （同じボタンをもう一度押すと、本文の表示に戻る）
 */

// 【投稿編集機能の追加】
// accountId：ログイン中のユーザーID
// onEdit：編集ボタンを押したときの処理
function SavedPostModal({
  post,
  onClose,
  onComment,
  onDeleteComment,
  accountName,
  accountId,
  onSave,
  isProfileDetail,
  onEdit,
}) {
  useEffect(() => {
    const scrollY = window.scrollY;
    const body = document.body;
    const root = document.documentElement;
    const previousBodyStyles = {
      overflow: body.style.overflow,
      position: body.style.position,
      top: body.style.top,
      left: body.style.left,
      right: body.style.right,
      width: body.style.width,
    };
    const previousRootOverflow = root.style.overflow;

    body.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${scrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    root.style.overflow = "hidden";

    return () => {
      Object.assign(body.style, previousBodyStyles);
      root.style.overflow = previousRootOverflow;
      window.scrollTo(0, scrollY);
    };
  }, []);

  return (
    <div className="overlay">
      <section
        className="post-detail-modal"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="post-detail-modal-toolbar">
          {!isProfileDetail && post.userId === accountId && (
            <button className="post-detail-edit" onClick={() => onEdit(post)}>
              編集
            </button>
          )}
          {/* コメント一覧。自分のコメントは右（mine）、他の人は左（other） */}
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
                    <span className="chat-avatar">⚪</span>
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
                        削除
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
          {/* 地図 */}
          {activeAction === "map" && (
            <div className="inline-place">
              <b>
                <ReverseLocationName post={post} />
              </b>
              <LocationMap post={post} className="inline-location-map" />
            </div>
          )}
        </div>
        <img src={post.image} alt={post.location} />
        {/* 下部の切り替えボタン */}
        <div className="saved-actions">
          <button
            className={activeAction === "comment" ? "active-action" : ""}
            onClick={() =>
              setActiveAction((current) =>
                current === "comment" ? "photo" : "comment",
              )
            }
          >
            <span className="action-icon">💬</span>
            <span className="action-label">コメント</span>
          </button>

          <button
            className={activeAction === "map" ? "active-action" : ""}
            onClick={() =>
              setActiveAction((current) =>
                current === "map" ? "photo" : "map",
              )
            }
          >
            <span className="action-icon">📍</span>
            <span className="action-label">場所確認</span>
          </button>

          <button
            className={post.saved ? "active-save-action" : ""}
            onClick={() => onSave(post.id)}
            aria-label="保存"
          >
            <span className="action-icon">📁</span>
            <span className="action-label">保存</span>
          </button>

          <button
            className="post-detail-close"
            onClick={onClose}
            aria-label="閉じる"
          >
            ×
          </button>
        </div>
        <PostCard
          post={post}
          onSave={onSave}
          onComment={onComment}
          onProfile={() => {}}
          accountName={accountName}
          accountId={accountId}
        />
      </section>
    </div>
  );
}

/* ───────────────────────────────────────────────────────────
 * 5. App 本体
 * ─────────────────────────────────────────────────────────── */
function readSharedGoogleMapUrl() {
  const params = new URLSearchParams(window.location.search);
  const isShareLaunch =
    params.get("source") === "share" ||
    params.has("share_url") ||
    params.has("url") ||
    params.has("text");
  const candidates = [
    params.get("share_url"),
    params.get("url"),
    params.get("text"),
    params.get("title"),
  ]
    .filter(Boolean)
    .flatMap((value) => {
      const directUrls = value.match(/https?:\/\/[^\s<>]+/g);
      if (directUrls) return directUrls;

      // Shortcuts may encode the shared URL once for the query and once more
      // while constructing the destination URL. Decode up to three layers.
      let decoded = value.trim();
      for (let i = 0; i < 3 && !/^https?:\/\//i.test(decoded); i += 1) {
        try {
          const next = decodeURIComponent(decoded);
          if (next === decoded) break;
          decoded = next;
        } catch {
          break;
        }
      }
      return decoded.match(/https?:\/\/[^\s<>]+/g) || [decoded];
    })
    .map((value) => value.replace(/[),.]+$/, ""));
  const sharedUrl = candidates.find((value) => {
    try {
      const host = new URL(value).hostname.toLowerCase();
      return (
        host.includes("google.") ||
        host === "goo.gl" ||
        host.endsWith("goo.gl") ||
        host === "g.page" ||
        host.endsWith(".g.page")
      );
    } catch {
      return false;
    }
  });

  if (sharedUrl) sessionStorage.setItem("moglog_shared_google_map_url", sharedUrl);
  if (isShareLaunch) {
    window.history.replaceState(
      {},
      document.title,
      `${window.location.pathname}${window.location.hash}`,
    );
  }
  return sharedUrl || sessionStorage.getItem("moglog_shared_google_map_url") || "";
}

function App() {
  /*
   * ── 状態（state）の一覧 ──
   *   account   … 現在ログイン中のユーザー { id, userId, name, profile }
   *               再読み込み後もログイン状態を保てるよう、localStorage の
   *               moglog_current にも保存している
   *   screen    … 表示する画面（"auth" / "setup" / "home" / "create"）
   *   tab       … 通常画面での下タブ（"home" / "mypage"）
   *   posts     … 見える投稿の一覧（Supabaseから読み込む）
   *   modalPost … プロフィールモーダルの対象の投稿
   *   mapPost   … 地図モーダルの対象の投稿
   *   savedPost … 投稿詳細モーダルの対象の投稿
   *   socialType… フォロー一覧モーダルの種類（"follow" / "follower"）
   *   toast     … 画面下に一時的に出す通知文
   */
  const [sharedGoogleMapUrl, setSharedGoogleMapUrl] = useState(
    () => readSharedGoogleMapUrl(),
  );
  const [account, setAccount] = useState(() =>
    JSON.parse(localStorage.getItem("moglog_current") || "null"),
  );
  // 起動時の画面: ログイン済みなら（好み設定が済んでいれば）ホーム、なければ好み設定。未ログインならログイン画面
  const [screen, setScreen] = useState(
    account
      ? account.profile
        ? sharedGoogleMapUrl
          ? "create"
          : "home"
        : "setup"
      : "auth",
  );
  const [tab, setTab] = useState("home");
  const [posts, setPosts] = useState([]);
  const postsLoadSequenceRef = useRef(0);
  const [modalPost, setModalPost] = useState(null);
  const [mapPost, setMapPost] = useState(null);
  // 【投稿編集機能の追加】
  // 投稿詳細モーダルで表示している投稿を保持する
  const [savedPost, setSavedPost] = useState(null);
  // 現在編集している投稿を保持する
  const [editingPost, setEditingPost] = useState(null);
  const [profileDetailPost, setProfileDetailPost] = useState(null);
  const [socialType, setSocialType] = useState(null);
  const [toast, setToast] = useState("");

  // 投稿一覧をSupabaseから読み込んで、posts に入れる
  // 複数の再取得が重なった場合は、最後に開始した取得だけを反映する
  const loadPosts = async () => {
    const sequence = ++postsLoadSequenceRef.current;
    try {
      const nextPosts = await fetchPosts();
      if (sequence === postsLoadSequenceRef.current) setPosts(nextPosts);
    } catch (e) {
      console.log("load posts error:", e.message);
    }
  };

  // マイページに出すフォロー数・フォロワー数
  const [counts, setCounts] = useState({ following: 0, followers: 0 });

  // 人数をSupabaseから読み込んで、counts に入れる
  const loadCounts = async () => {
    try {
      setCounts(await fetchCounts());
    } catch (e) {
      console.log("load counts error:", e.message);
    }
  };

  // ログインしたとき（ユーザーが切り替わったとき）に、投稿と人数を読み込む
  useEffect(() => {
    const accountId = account?.id;
    if (!accountId) return;

    queueMicrotask(() => {
      loadPosts();
      loadCounts();
    });

    // コメントが追加されたら、すぐに投稿一覧を再取得して通知へ反映する
    const commentsChannel = supabase
      .channel(`comments-${accountId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "comments" },
        loadPosts,
      )
      .subscribe();

    // Realtimeが使えない環境でも通知が更新されるよう、短い間隔で再取得する
    const pollTimer = window.setInterval(loadPosts, 5000);

    return () => {
      window.clearInterval(pollTimer);
      supabase.removeChannel(commentsChannel);
    };
  }, [account?.id]);

  // ログインまたは登録に成功したときの処理
  // アカウントを覚え、好み設定が済んでいればホーム、まだなら好み設定画面へ進む
  const login = (nextAccount) => {
    setAccount(nextAccount);
    localStorage.setItem("moglog_current", JSON.stringify(nextAccount));
    setScreen(nextAccount.profile ? (sharedGoogleMapUrl ? "create" : "home") : "setup");
  };

  // 好み設定をSupabaseのprofilesへ保存する
  const saveProfile = async (profile) => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("profiles")
      .update({
        favorite_foods: profile.favoriteFoods,
        spicy_pref: profile["辛さ"],
        sweet_pref: profile["甘さ"],
        strength_pref: profile["濃さ"],
      })
      .eq("id", user.id);

    if (error) {
      console.log("profile save error:", error.message);
      alert("好みの保存に失敗しました");
      return;
    }

    // 保存できたら、画面側のアカウント情報も更新してホームへ進む
    const next = { ...account, profile };
    setAccount(next);
    localStorage.setItem("moglog_current", JSON.stringify(next));
    setScreen(sharedGoogleMapUrl ? "create" : "home");
  };

  // 表示名をSupabaseのprofilesへ保存する（マイページの「プロフィール編集」から）
  const updateName = async (name) => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: name })
      .eq("id", user.id);

    if (error) {
      console.log("name update error:", error.message);
      alert("表示名の変更に失敗しました");
      return;
    }

    const next = { ...account, name };
    setAccount(next);
    localStorage.setItem("moglog_current", JSON.stringify(next));
  };

  // 保存 / 保存解除を切り替える
  const toggleSave = async (id) => {
    const target = posts.find((p) => p.id === id);
    if (!target) return;
    const nextSaved = !target.saved;

    // 先に画面を更新し、失敗したら元に戻す（反応を速く見せるため）
    setPosts((old) =>
      old.map((p) => (p.id === id ? { ...p, saved: nextSaved } : p)),
    );
    try {
      await toggleSaveRemote(id, nextSaved);
    } catch (e) {
      console.log("save error:", e.message);
      setPosts((old) =>
        old.map((p) => (p.id === id ? { ...p, saved: !nextSaved } : p)),
      );
      alert("保存に失敗しました");
    }
  };

  // コメントを追加する。Supabaseの実データ（ID・時刻・投稿者）で一覧に反映する
  const addComment = async (id, text) => {
    let addedComment;
    try {
      addedComment = await addCommentRemote(id, text);
    } catch (e) {
      console.log("comment error:", e.message);
      alert("コメントの送信に失敗しました");
      return;
    }

    setPosts((old) =>
      old.map((post) => {
        if (post.id !== id) return post;

        const comments = post.comments.some(
          (item) => item.id === addedComment.id,
        )
          ? post.comments
          : [...post.comments, addedComment];

        return { ...post, comments };
      }),
    );
  };

  const deleteComment = async (commentId) => {
    try {
      await deleteCommentRemote(commentId);

      setPosts((old) =>
        old.map((post) => ({
          ...post,
          comments: post.comments.filter((item) => item.id !== commentId),
        })),
      );
    } catch (e) {
      console.log("comment delete error:", e.message);
      alert("コメントの削除に失敗しました");
    }
  };

  // 投稿者のプロフィールモーダルを開く
  // 投稿にプロフィールが入っていればそれを使い、なければ（自分の投稿のときだけ）自分のプロフィールを使う
  const openProfile = (post) =>
    setModalPost(
      post.profile
        ? post
        : {
          userId: post.userId,
          name: post.userName,
          avatar: (post.userName || "も")[0],
        },
    );

  // フォロー欄から選んだ相手のプロフィールを開く
  const openSocialProfile = async (person) => {
    // 相手のプロフィール情報をSupabaseから取得する
    const { data, error } = await supabase
      .from("profiles")
      .select(
        "display_name, favorite_foods, spicy_pref, sweet_pref, strength_pref",
      )
      .eq("id", person.id)
      .single();

    // 取得に失敗した場合
    if (error) {
      console.log("profile fetch error:", error.message);
      alert("プロフィールの取得に失敗しました");
      return;
    }

    // プロフィールモーダルに表示する情報を設定する
    setModalPost({
      userId: person.id,
      name: data.display_name || person.name,
      avatar: (data.display_name || person.name || "も")[0],
      profile: {
        favoriteFoods: data.favorite_foods || "",
        辛さ: data.spicy_pref ?? 2,
        甘さ: data.sweet_pref ?? 2,
        濃さ: data.strength_pref ?? 1,
      },
    });
  };

  // 投稿を作成する。保存できたら一覧を読み込み直して、ホームへ戻る
  const createPost = async (post) => {
    try {
      await createPostRemote(post);
      await loadPosts();
      sessionStorage.removeItem("moglog_shared_google_map_url");
      setSharedGoogleMapUrl("");
      setScreen("home");
      setTab("home");
    } catch (e) {
      console.log("create post error:", e.message);
      alert("投稿に失敗しました");
    }
  };

  // 【投稿編集機能の追加】投稿を更新する
  const updatePost = async (post) => {
    try {
      // Supabaseの投稿情報と写真を更新
      await updatePostRemote(post);

      // 投稿一覧を読み込み直す
      await loadPosts();

      // 編集状態を解除してマイページへ戻る
      setEditingPost(null);
      setScreen("home");
      setTab("mypage");

    } catch (e) {
      console.log("update post error:", e.message);
      alert("投稿の更新に失敗しました");
    }
  };

  // 投稿を削除する。Supabaseで消せたら、画面の一覧からも外し、詳細モーダルも閉じる
  const deletePost = async (postId) => {
    const target = posts.find((p) => p.id === postId);
    if (!target) return;
    try {
      await deletePostRemote(target);
    } catch (e) {
      console.log("delete post error:", e.message);
      alert("削除に失敗しました");
      return;
    }
    setPosts((old) => old.filter((p) => p.id !== postId));
    setSavedPost(null);
  };

  // logout：Supabaseのセッションを切り、アカウント状態とタブをリセットしてログイン画面へ戻す。
  const logout = async () => {
    await supabase.auth.signOut();
    localStorage.removeItem("moglog_current");
    setAccount(null);
    setTab("home");
    setScreen("auth");
  };

  /* ── 画面の切り替え ──
   * screen が auth ならログイン画面、setup なら好み設定だけを表示する。
   * （ここで return するので、下の通常画面は描画されない）
   */
  if (screen === "auth") return <AuthScreen onLogin={login} />;
  if (screen === "setup")
    return <ProfileSetup account={account} onSave={saveProfile} />;

  // 通常画面では投稿作成・ホーム・マイページを同じapp-shell内へ描画し、下部ナビで切り替える。
  return (

    <div className="app-shell">
      {/* 【投稿編集機能の追加】編集画面 */}
      {screen === "edit" ? (
        <CreatePost
          key={editingPost?.id || "edit"}
          account={account}
          initialPost={editingPost}
          onCancel={() => {
            setEditingPost(null);
            setScreen("home");
            setTab("mypage");
          }}
          // 保存処理は次のステップで追加する
          onCreate={updatePost}
        />
      ) : screen === "create" ? (
        <CreatePost
          key={sharedGoogleMapUrl || "create"}
          account={account}
          initialGoogleMapUrl={sharedGoogleMapUrl}
          onCancel={() => {
            sessionStorage.removeItem("moglog_shared_google_map_url");
            setSharedGoogleMapUrl("");
            setScreen("home");
          }}
          onCreate={createPost}
        />
      ) : tab === "home" ? (
        <Home
          posts={posts}
          onSave={toggleSave}
          onComment={addComment}
          onDeleteComment={deleteComment}
          onProfile={openProfile}
          onMap={setMapPost}
          onCreate={() => setScreen("create")}
          accountName={account?.name}
          accountId={account?.id}
          onOpenFollowRequests={() => {
            setTab("mypage");
            setScreen("home");
            setSocialType("follower");
          }}
          onOpenFollowing={() => {
            setSocialType("follow-actions");
          }}
        />
      ) : (
        <MyPage
          account={account}
          posts={posts}
          counts={counts}
          onEditProfile={() => setScreen("setup")}
          onEditPreferences={() => setScreen("setup")}
          onUpdateName={updateName}
          onOpenSavedPost={setSavedPost}
          onOpenOwnPost={setSavedPost}
          onCopyId={() => {
            // ユーザーIDをコピーしたとき、1.8秒だけ通知を出す
            setToast("ユーザーIDをコピーしました");
            setTimeout(() => setToast(""), 1800);
          }}
          onSocial={setSocialType}
          onDeletePost={deletePost}
          onLogout={logout}
        />
      )}

      {/* 下部ナビ。投稿作成画面では出さない */}
      {screen !== "create" && screen !== "edit" && (
        <nav className="bottom-nav">
          <button
            className={tab === "home" ? "active" : ""}
            onClick={() => {
              // すでにホーム画面を見ている場合は、一番上までスクロールして戻る
              if (tab === "home" && screen === "home") {
                window.scrollTo({ top: 0, behavior: "smooth" });
                document
                  .querySelector(".home-screen")
                  ?.scrollTo({ top: 0, behavior: "smooth" });
                return;
              }

              // 別のタブや画面にいる場合は、これまで通りホームへ切り替える
              setTab("home");
              setScreen("home");
            }}
          >
            <span>⌂</span>
            <small>ホーム</small>
          </button>
          <button
            className={tab === "mypage" ? "active" : ""}
            onClick={() => {
              setTab("mypage");
              setScreen("home");
            }}
          >
            <span>♙</span>
            <small>マイページ</small>
          </button>
        </nav>
      )}

      {/* ── モーダル。対象のstateが入っているときだけ表示する ── */}
      {mapPost && <MapModal post={mapPost} onClose={() => setMapPost(null)} />}
      {savedPost && (
        <SavedPostModal
          // 開いたあとにコメントや保存が変わっても反映されるよう、最新の投稿を探して渡す
          post={posts.find((p) => p.id === savedPost.id) || savedPost}
          onClose={() => setSavedPost(null)}

          // 【投稿編集機能の追加】
          // 編集ボタンを押したとき、対象の投稿を保存して編集画面へ移動する
          onEdit={(post) => {
            setEditingPost(post);
            setSavedPost(null);
            setScreen("edit");
            setTab("mypage");
          }}

          onComment={addComment}
          onDeleteComment={deleteComment}
          accountName={account?.name}
          accountId={account?.id}
          onSave={(id) => {
            const target = posts.find((post) => post.id === id);
            toggleSave(id);
            // 保存を外したときは、保存一覧から消えるのでモーダルも閉じる
            if (target?.saved) setSavedPost(null);
          }}
        />
      )}
      {socialType && (
        <SocialListModal
          type={socialType}
          onOpenProfile={openSocialProfile}
          onClose={() => {
            setSocialType(null);
            // フォロー関係が変わった可能性があるので、人数と投稿一覧を読み込み直す
            loadCounts();
            loadPosts();
          }}
        />
      )}

      {modalPost && (
        <ProfileModal
          post={modalPost}
          posts={posts}
          onClose={() => setModalPost(null)}
          onOpenPost={setProfileDetailPost}
        />
      )}
      {profileDetailPost && (
        <SavedPostModal
          post={
            posts.find((p) => p.id === profileDetailPost.id) ||
            profileDetailPost
          }
          onClose={() => setProfileDetailPost(null)}
          onComment={addComment}
          onDeleteComment={deleteComment}
          accountName={account?.name}
          isProfileDetail={true}
          accountId={account?.id}
          onSave={(id) => {
            const target = posts.find((post) => post.id === id);
            toggleSave(id);
            if (target?.saved) setProfileDetailPost(null);
          }}
        />
      )}
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

/* 写真を4:3の投稿枠に切り抜く。切り抜き位置は画像全体のうち0〜100%で指定する。 */
async function cropPostImage(dataUrl, position = { x: 50, y: 50, scale: 1 }) {
  return await new Promise((resolve, reject) => {
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      const targetRatio = 4 / 3;
      let baseWidth = image.width;
      let baseHeight = image.height;

      if (image.width / image.height > targetRatio) {
        baseWidth = image.height * targetRatio;
      } else {
        baseHeight = image.width / targetRatio;
      }

      const scale = Math.max(1, Math.min(3, position.scale || 1));
      const sourceWidth = baseWidth / scale;
      const sourceHeight = baseHeight / scale;
      const sourceX = (image.width - sourceWidth) * ((position.x ?? 50) / 100);
      const sourceY =
        (image.height - sourceHeight) * ((position.y ?? 50) / 100);

      const canvas = document.createElement("canvas");
      canvas.width = Math.round(sourceWidth);
      canvas.height = Math.round(sourceHeight);
      const context = canvas.getContext("2d");
      context.drawImage(
        image,
        sourceX,
        sourceY,
        sourceWidth,
        sourceHeight,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      resolve(canvas.toDataURL("image/jpeg", 0.7));
    };
    image.onerror = reject;
    image.src = dataUrl;
  });
}

/*
 * Googleマップ共有URLから店名・座標・住所候補を解析する共通関数
 * - 店名: URLの/path/place/xxxから取得
 * - 座標: URLのクエリパラメータまたはパスから取得
 * - 住所: URLのクエリパラメータ?q=xxx から取得
 */
// 文字列が「住所」らしいかどうかを判定するヘルパー
function looksLikeAddress(text) {
  if (!text) return false;
  const trimmed = text.trim();
  // 郵便番号、または都道府県名、または「日本、」で始まる場合は住所とみなす
  return (
    /^〒?\d{3}-?\d{4}/.test(trimmed) ||
    /^(日本[、,\s]*)?(北海道|東京都|(?:大阪|京都)府|.{2,3}県)/.test(trimmed) ||
    /[都道府県].*[市区町村郡]/.test(trimmed)
  );
}

// 1つの文字列に「店名」と「住所」が混ざっている場合に分離するヘルパー
function splitNameAndAddress(rawText) {
  const text = (rawText || "")
    .replace(/\+/g, " ")
    .replace(/\u3000/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return { name: "", address: "" };

  const normalizeForAddress = (value) =>
    value
      .replace(/[０-９]/g, (char) => String.fromCharCode(char.charCodeAt(0) - 0xfee0))
      .replace(/[－－−]/g, "-")
      .replace(/丁目/g, "丁目")
      .replace(/番地/g, "番地");

  const removePostalCode = (address) =>
    (address || "")
      .replace(/^〒?\d{3}-?\d{4}\s*/, "")
      .replace(/^〒?\d{3}-?\d{4}/, "")
      .replace(/^日本[、,\s]+/, "")
      .trim();

  const valueWithoutPostal = text.replace(/^〒?\d{3}-?\d{4}\s*/, "").trim();
  const normalized = normalizeForAddress(valueWithoutPostal);

  // 番地の末尾までを住所にし、残りを店名にする。
  // 例: 西岡１０７−１ 寿司・しゃぶしゃぶ ゆず庵 つくば店
  // 例: 松代１丁目７−８ レミーのハンバーグ食堂
  const housePatterns = [
    /\d+丁目\d+(?:番地?|号)?(?:-\d+)?/,
    /\d+-\d+(?:-\d+)?/,
    /\d+番地?\d*(?:-\d+)*/,
  ];

  for (const pattern of housePatterns) {
    const match = normalized.match(pattern);
    if (match?.index == null) continue;

    const addressEndInOriginal = match.index + match[0].length;
    const afterNumber = valueWithoutPostal.slice(addressEndInOriginal).trim();
    const address = valueWithoutPostal.slice(0, addressEndInOriginal).trim();

    if (/(都|道|府|県)/.test(address)) {
      // 番地の直後に店名がスペース区切りで続く
      if (afterNumber) {
        return { name: afterNumber.trim(), address: removePostalCode(address) };
      }

      return { name: "", address: removePostalCode(address) };
    }
  }

  // 番地表記がない住所では、末尾の店名だけを推測せず住所として扱う
  if (/^(日本[、,\s]*)?(北海道|東京都|(?:大阪|京都)府|.{2,3}県)/.test(valueWithoutPostal)) {
    return { name: "", address: removePostalCode(valueWithoutPostal) };
  }

  // 店名と住所が逆順の場合は店名を先頭として扱う
  const addrStartMatch = text.match(
    /\s+(〒?\d{3}-?\d{4}.*|日本[、,\s]+.*|(?:北海道|東京都|(?:大阪|京都)府|.{2,3}県)[^\s]*[市区町村郡].*)$/
  );
  if (addrStartMatch && addrStartMatch.index > 0) {
    return {
      name: text.slice(0, addrStartMatch.index).trim(),
      address: removePostalCode(addrStartMatch[1].trim()),
    };
  }

  if (looksLikeAddress(text)) {
    return { name: "", address: removePostalCode(text) };
  }

  return { name: text, address: "" };
}

function parseGoogleMapsUrl(rawUrl) {
  const value = (rawUrl || "").trim();
  if (!value) return null;

  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host !== "maps.google.com" &&
    host !== "www.google.com" &&
    host !== "google.com" &&
    host !== "maps.app.goo.gl" &&
    host !== "goo.gl" &&
    host !== "share.google" &&
    !host.endsWith(".google.co.jp") &&
    !host.endsWith(".google.com")
  ) {
    return null;
  }

  let latitude = null;
  let longitude = null;

  const patterns = [
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,|\/|\?|$)/,
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/,
  ];

  for (const pattern of patterns) {
    const match = value.match(pattern);
    if (match) {
      latitude = Number(match[1]);
      longitude = Number(match[2]);
      break;
    }
  }

  for (const key of ["q", "query", "ll", "daddr"]) {
    const candidate = parsed.searchParams.get(key);
    if (candidate) {
      const coordinateMatch = candidate.match(
        /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/
      );
      if (coordinateMatch) {
        latitude = Number(coordinateMatch[1]);
        longitude = Number(coordinateMatch[2]);
      }
      break;
    }
  }

  let name = "";
  let addressText = "";

  const decodePart = (part) => {
    try {
      return decodeURIComponent(part).replace(/\+/g, " ").trim();
    } catch {
      return part.replace(/\+/g, " ").trim();
    }
  };

  // 1. /place/xxx の解析
  const placeMatch = parsed.pathname.match(/\/place\/([^/]+)(?:\/([^/]+))?/);
  if (placeMatch) {
    const firstPart = decodePart(placeMatch[1]);
    const split = splitNameAndAddress(firstPart);
    name = split.name;
    addressText = split.address;

    if (!addressText && placeMatch[2] && !placeMatch[2].startsWith("@")) {
      addressText = decodePart(placeMatch[2]);
    }
  }

  // 2. クエリパラメータ (?q= など) の解析
  const addressQuery =
    parsed.searchParams.get("q") ||
    parsed.searchParams.get("query") ||
    parsed.searchParams.get("daddr") ||
    "";

  if (addressQuery && !/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(addressQuery.trim())) {
    const parts = addressQuery
      .split(/[,、]/)
      .map((part) => part.trim())
      .filter(Boolean);

    if (parts.length >= 2) {
      // 「店名, 住所」または「日本, 〒..., 住所, 店名」のようなカンマ区切りを判定
      const addressParts = [];
      const nameParts = [];
      for (const p of parts) {
        if (p === "日本" || looksLikeAddress(p)) {
          addressParts.push(p);
        } else {
          nameParts.push(p);
        }
      }
      if (!name && nameParts.length > 0) name = nameParts[0];
      if (!addressText && addressParts.length > 0) {
        addressText = addressParts.filter((p) => p !== "日本").join(" ");
      }
    } else {
      const split = splitNameAndAddress(addressQuery);
      if (!name && split.name) name = split.name;
      if (!addressText && split.address) addressText = split.address;
    }
  }

  const gps =
    latitude != null && longitude != null ? { latitude, longitude } : null;

  return { name, addressText, addressQuery, gps };
}

export default App;
