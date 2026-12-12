このプロジェクトは Astro 上に構築された管理画面付き CMS「EmDash」のサイトです。

## コマンド

```bash
npm run dev              # Astro 開発サーバーを起動
npx emdash types         # 稼働中のサイトから TypeScript 型定義を再生成
```

管理画面は `http://localhost:4321/_emdash/admin` にあります。

## 主なファイル

| ファイル | 役割 |
| --- | --- |
| `astro.config.mjs` | `emdash()` インテグレーション、DB、ストレージの Astro 設定 |
| `src/live.config.ts` | EmDash ローダー登録（定型ファイルのため原則変更しない） |
| `seed/seed.json` | スキーマ定義＋初期データ（コレクション、フィールド、タクソノミー、メニュー、ウィジェット） |
| `emdash-env.d.ts` | コレクション用の自動生成型定義（開発サーバー起動時に再生成） |
| `src/layouts/Base.astro` | EmDash 連携を含む共通ベースレイアウト（メニュー、検索、ページ構成） |
| `src/pages/` | Astro ページ群（すべてサーバーサイドレンダリング） |

## スキル（`.agents/skills/`）

該当する作業を行う際は、`.agents/skills/` 配下のスキルを参照してください。

- **building-emdash-site** -- コンテンツ取得、Portable Text 描画、スキーマ設計、シード、サイト機能（メニュー・ウィジェット・検索・SEO・コメント・執筆者表示）。基本はここから参照。
- **creating-plugins** -- フック、ストレージ、管理画面 UI、API ルート、Portable Text ブロック型を持つ EmDash プラグイン開発。
- **emdash-cli** -- コンテンツ管理、シード、型生成、ビジュアル編集フローなどの CLI コマンド。

## ドキュメント

EmDash 公式ドキュメントは MCP サーバー（`https://docs.emdashcms.com/mcp`）で提供されています。API・フック・設定項目・フィールド型・実装パターンを確認する際は、記憶に頼らず `search_docs` で最新ドキュメントを参照してください。

このテンプレートには `.mcp.json`、`.cursor/mcp.json`、`.vscode/mcp.json` が同梱されており、Claude Code / Cursor / VS Code では自動検出されます。その他のツール（OpenCode、Windsurf など）は [docs.emdashcms.com/docs-mcp](https://docs.emdashcms.com/docs-mcp) を参考に初回設定を行ってください。

## 運用ルール（Rules）

- すべてのコンテンツページはサーバーサイドレンダリング（`output: "server"`）とし、CMS コンテンツに `getStaticPaths()` は使わない。
- 画像フィールドは文字列ではなくオブジェクト（`{ src, alt }`）として扱い、`"emdash/ui"` の `<Image image={...} />` を使用する。
- `entry.id` は URL 用のスラッグ、`entry.data.id` は DB の ULID（`getEntryTerms` などの API 呼び出し用）。
- Astro のキャッシュを有効にしている場合、コンテンツ取得のキャッシュヒントを `Astro.cache.set(cacheHint)` に渡す。キャッシュ対象ルートでサイト設定・メニュー・タクソノミー・ウィジェットエリアを描画する際は `WithCacheHint` 系関数を使用する。
- クエリで指定するタクソノミー名はシードの `"name"` と完全一致させる（例：`"categories"` ではなく `"category"`）。
- メディアファイルのアップロードは、出力トークン消費を抑えるため MCP の `media_upload`（base64）ではなく EmDash CLI（`npx emdash media upload <file> --url https://weblabo.net --alt "..." --json`）を使用する。
- 記事本文やコード例の中では、本番サイトの URL（`https://weblabo.net`）ではなくサンプル／プレースホルダー URL（例：`https://example.com`）を使用する。
- テーマ配布を前提とするため、`src/` 配下のページ・コンポーネント・API・プラグインには、サイト固有のドメイン（`weblabo.net` 等）・サイト名・メールアドレス・API キー・AI Search インスタンス ID などをハードコーディングしない。環境変数（`SITE_URL` / `wrangler.jsonc` / `.env`）、リクエストの `origin`、または EmDash のサイト設定（`getSiteSettings()`）から動的に取得する。
- `wrangler.jsonc` にサイト固有の環境変数・バインディングを追加または変更した場合は、プレースホルダー化した `wrangler.jsonc.example` も同期して更新する。
- 公開ページに視覚的・レイアウト上のデザイン変更を実装／デプロイする際は、必ず事前に画面モックアップ画像を作成してユーザーの承認を得る。
- PCを操作するときは、ユーザーの作業を妨げないようバックグラウンド操作を優先する。ウィンドウを前面に出す必要がある場合は、操作前にユーザーに知らせる。
- 対象ブラウザが最小化されている場合は、Dots が既存ウィンドウをユーザーの作業ウィンドウの背面に復元し、入力フォーカスを維持したまま cua-driver で操作を続ける。
- サイトの視覚的な確認や参考サイトのチェックには、ブラウザ自動テストではなく `cua-driver` MCP を使用する。本番反映後の管理画面を含め、目視確認はバックグラウンドで行う。`cua-driver call list_windows` で既存の対象ウィンドウを特定し、その `pid` と `window_id` を指定して `get_window_state` でスクリーンショットを取得する。ブラウザを前面に出さず、取得した画像で表示を確認する。
- 記事やドキュメント用に取得する画面キャプチャは、`cua-driver` でブラウザの開発者ツール（デバイスのツールバー：レスポンシブ設定）を起動して横幅 `1200px` を基準にサイズ調整（高さはキャプチャ対象に応じて適切に設定）したうえで取得し、必要に応じてクリップやトリミングを行う。

## テンプレート構成

投稿（posts）、固定ページ（pages）、カテゴリ、タグ、全文検索、RSS を備えたブログテンプレートです。個人ブログ、技術ブログ、ニュースレターなど「文章が主役」のサイト向けに設計されています。

## ページ構成

| ページ | パス | 表示内容 |
| --- | --- | --- |
| トップ | `/` | ピックアップカルーセル、新着記事グリッド |
| 記事一覧 | `/posts` | サムネイル・抜粋・執筆者・タグ付きの行リスト（カーソルページネーション） |
| 記事詳細 | `/posts/[slug]` | タグ、タイトル、抜粋、アイキャッチ、本文（`--content-width`）、目次・前後ナビ・関連記事・人気記事 |
| 検索 | `/search` | 記事の全文検索（タイトル一致箇所のハイライト付き） |
| 固定ページ | `/pages/[slug]` | 静的ページ本文（Portable Text） |
| カテゴリ別 | `/category/[slug]` | 指定カテゴリの記事カード一覧 |
| タグ別 | `/tag/[slug]` | 指定タグの記事カード一覧 |
| RSS | `/rss.xml` | 配信用 RSS フィード |

## スキーマ

- `posts` コレクション: `title`、`featured_image`、`content`（Portable Text）、`excerpt`（text）
- `pages` コレクション: `title`、`content`（Portable Text）。`/about` などで使用
- タクソノミー: `category`、`tag`
- メニュー: `primary`（初期値: Home, About, Posts 等）

サイト設定には `title` と `tagline` があり、ヘッダー・トップページ紹介・フッターなどで利用されます。

## デザインの特徴

ニュートラルなエディトリアル調の配色（オフホワイトの背景 `--color-bg`、白いサーフェス `--color-surface`、濃色インク）をベースに、`--color-brand` がボタン・リンク・フォーカスリング・モノグラムを駆動します。ダークモードは同じスケールで反転します。

各ページは左右のヘアラインレールを持つフレーム（`.frame`）と、全幅セクション（`.band`）で構成されます。カードは 1px 枠線と柔らかい影を持ち、内側の画像と角丸が同心円状（`--radius-xl` カード = `--radius-lg` 画像 + `--card-padding`）になるよう設計されています。

## カスタマイズ方針

デザイントークンの初期値は `src/styles/tokens.css` に定義されています。見た目を調整する場合は、`tokens.css` や `Base.astro` を直接書き換えずに、`src/styles/theme.css` で変数を上書きしてください（`theme.css` は `@layer base` 外のため常に優先されます）。

色は `light-dark(<ライト値>, <ダーク値>)` で定義されているため、単色で上書きするとライト・ダーク両方が変わります。両モードを分けたい場合は `light-dark()` を維持してください。ブランドカラーを変更する際は `--color-brand`、`--color-brand-hover`、`--color-on-brand` をセットで指定します。

`Base.astro` は `.frame`、`.band`、`.section`、`.intro`、`.eyebrow`、`.chip`、`.btn`、`.post-grid` などの共通パーツを定義しています。記事カードは `src/components/PostCard.astro`（`card` / `feature` / `row` バリアント）、執筆者表示は `src/components/Byline.astro` が担当します。

主な CSS 変数（全量は `tokens.css` を参照）:

- `--color-brand`、`--color-brand-hover`、`--color-on-brand`、`--color-brand-ring`
- `--color-bg`、`--color-surface`、`--color-fill`、`--color-text`、`--color-text-secondary`、`--color-muted`、`--color-border`、`--color-ring`
- `--font-body`、`--font-heading`、`--font-mono`
- `--font-weight-heading` / `--font-weight-display`
- `--font-size-display`
- `--radius-sm` / `--radius` / `--radius-lg` / `--radius-xl` / `--radius-full`、`--card-padding`
- `--shadow-card`、`--shadow-card-hover`
- `--content-width`（`theme.css` で `720px` に上書き済み） -- 記事本文カラム幅
- `--wide-width`（`1200px`） -- フレーム全体の最大幅
- `--frame-margin` / `--frame-padding` -- レール内外の余白
- `--meta-col-width` / `--gutter-width` -- 記事左右レールの幅
- `--avatar-size-{xs,sm,md,lg}` -- 執筆者アバターサイズ

## 注意事項（やってはいけないこと）

- 第2のアクセントカラーや色付きのセクション背景を安易に追加しない（アクセント色は `--color-brand` に集約する）。
- フレーム構造を壊さない（新しいセクションは `.band` ＋ `.frame` の中に配置し、レールと罫線を揃える）。
- 「ブログへようこそ」のような汎用の仮コピーを使わず、サイトの内容が伝わるタグラインを設定する。
- 同じ仮記事を複数並べてホームを埋めない。実記事数に合わせて表示する。
- 投稿にコメント機能を有効化する場合は、公開前にモデレーション設定を行うか、`commentsEnabled` とコメント UI を削除する。

## 記事作成

- 「記事を作成して」と依頼されたら、既定のルールに従ってアイキャッチを設定し、本文に内容に即したスクリーンショットを挿入して、EmDashの「記事」に下書きとして登録する。
- アイキャッチを作成するときは、各タグの文字色と背景色のコントラスト比を4.5:1以上にする。背景色が変化する場合は、文字の背後で最もコントラストが低い箇所でも基準を満たすことを確認する。
- 既存記事のアイキャッチを差し替えるときは、記事の公開日時を維持する。差し替え前にEmDashの `publishedAt` を控え、反映後に同じ値であることを確認する。

## デプロイ後の確認

- デプロイ後は、cua-driver のバックグラウンド操作で本番管理画面から対象機能を操作し、結果表示まで確認する。アクセシビリティ一括チェックでは「一括チェックを開始」を押し、完了後に記事と固定ページの違反・要確認の件数を確認する。

## 作業別のSkill適用

着手時に作業内容に対応するSkillの SKILL.md を読み、設計・実装・確認に適用する。複数分野にまたがる変更では該当するSkillを併用する。具体的な配色・部品・記事体裁には、このサイトの既存規約とユーザーの指定を優先する。

- 画面を新規作成するとき、または画面全体を見直すときは、`gemini-frontend-design`、`frontend-skill`、`design-system-skill` の3つを併用する。小さな修正では内容に応じて選ぶ。たとえば、見出しの強弱や余白の調整には `gemini-frontend-design`、HTML要素やキーボード操作の修正には `frontend-skill`、既存のボタンやフォームとの統一には `design-system-skill` を使う。画面で最初に読ませる情報と主な操作を決め、リンク・ボタン・フォームは用途に合うHTML要素を使う。公開画面と管理画面それぞれの既存部品・CSS変数を再利用し、プラグイン間で同じ操作の見た目と文言を揃える。
- UIの仕上がりは、cua-driverのバックグラウンド操作でPC幅とスマートフォン幅（375px）の実画面を確認する。長い見出しや表のはみ出し、リンクと本文の区別、キーボードフォーカス、実行中・完了・結果0件の表示を変更箇所に応じて確認する。
- 記事・README・操作手順・運用規約には documentation-standard を使う。読者の目的に合わせて見出しを組み、操作名・コード例・キャプチャを実装と照合する。記事はEmDashのプレビューで、装飾、画像、リンクを確認する。技術調査には research-best-practices、アイキャッチ生成には imagegen を併用する。
- 実装には development-workflow-skill と source-code-editor-skill、共通化には code-refactoring-standard、認証・権限の変更には security-best-practices を使う。EmDash固有の作業では上記のプロジェクト内Skillも併用する。
- ブランド指針、図表、Office文書・PDF、その他の専門作業には、その成果物に対応するSkillを選ぶ。完了報告では適用したSkillと実際に確認した点を簡潔に伝える。
