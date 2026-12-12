import { definePlugin } from "emdash";

export function createPlugin() {
	return definePlugin({
		id: "breeze-blocks",
		version: "0.2.0",
		admin: {
			portableTextBlocks: [
				{
					type: "callout",
					label: "コールアウト（補足・注意・ポイント）",
					description: "記事本文内に補足（note）・ポイント（tip）・注意（warning）の枠を挿入します",
					icon: "code",
					fields: [
						{
							type: "select",
							action_id: "tone",
							label: "種類",
							options: [
								{ label: "補足（note）", value: "note" },
								{ label: "ポイント（tip）", value: "tip" },
								{ label: "注意（warning）", value: "warning" },
							],
						},
						{
							type: "text_input",
							action_id: "heading",
							label: "見出し（省略時は種類に応じた自動ラベル）",
							placeholder: "例: 補足 / 注意点",
						},
						{
							type: "text_input",
							action_id: "body",
							label: "本文",
							multiline: true,
							placeholder: "補足や注意書きの内容を入力してください",
						},
					],
				},
				{
					type: "linkCard",
					label: "リンクカード（ブログカード）",
					description: "記事や外部サイトのURLから、タイトル・説明付きのリンクカードを表示します",
					icon: "link-external",
					fields: [
						{
							type: "text_input",
							action_id: "url",
							label: "URL",
							placeholder: "https://... または /posts/...",
						},
						{
							type: "text_input",
							action_id: "title",
							label: "タイトル（空欄時は自動取得）",
							placeholder: "省略可",
						},
						{
							type: "text_input",
							action_id: "description",
							label: "説明文（空欄時は自動取得）",
							multiline: true,
							placeholder: "省略可",
						},
					],
				},
				{
					type: "book",
					label: "書籍情報（技術書・書評用）",
					description: "技術書や関連書籍の書評末尾に、書籍情報と購入・公式リンクを表示します",
					icon: "link-external",
					fields: [
						{
							type: "text_input",
							action_id: "title",
							label: "書籍タイトル",
							placeholder: "例: 実践TypeScript / Webフロントエンド設計ガイド",
						},
						{
							type: "text_input",
							action_id: "author",
							label: "著者・訳者",
							placeholder: "例: 山田太郎 著 / 鈴木花子 訳",
						},
						{
							type: "text_input",
							action_id: "publisher",
							label: "出版社・出版年",
							placeholder: "例: オライリー・ジャパン / 技術評論社（2026）",
						},
						{
							type: "media_picker",
							action_id: "cover",
							label: "表紙画像",
						},
						{
							type: "text_input",
							action_id: "summary",
							label: "対象読者・おすすめポイント",
							multiline: true,
							placeholder: "どんなレベルの読者に向いているか、学べる要点など",
						},
						{
							type: "text_input",
							action_id: "amazon_url",
							label: "Amazon URL",
							placeholder: "https://www.amazon.co.jp/...",
						},
						{
							type: "text_input",
							action_id: "official_url",
							label: "出版社・公式 / サポートページ URL",
							placeholder: "https://...",
						},
					],
				},
				{
					type: "characterHeader",
					label: "キャラ見出し（評価テンプレート用）",
					description: "キャラクター評価記事の見出しボックス（サブラベル＋キャラ名）を表示します",
					icon: "code",
					fields: [
						{
							type: "text_input",
							action_id: "eyebrow",
							label: "サブラベル",
							placeholder: "例: おすすめキャラ①",
						},
						{
							type: "text_input",
							action_id: "name",
							label: "キャラ名",
							placeholder: "例: セアダス",
						},
					],
				},
				{
					type: "characterBuild",
					label: "キャラ育成型カード（評価テンプレート用）",
					description: "キャラ画像・評価・装備・ステータス表・解説・補足メモをまとめた枠カードを表示します",
					icon: "code",
					fields: [
						{
							type: "text_input",
							action_id: "title",
							label: "育成型名",
							placeholder: "例: ダンサー型",
						},
						{
							type: "media_picker",
							action_id: "image",
							label: "キャラ画像",
						},
						{
							type: "text_input",
							action_id: "rating",
							label: "評価（1〜10の数字で★を表示、または任意の文字列）",
							placeholder: "例: 10",
						},
						{
							type: "text_input",
							action_id: "rating_note",
							label: "評価の補足表記",
							placeholder: "例: (∞)",
						},
						{
							type: "text_input",
							action_id: "job",
							label: "兵種",
							placeholder: "例: ダンサー",
						},
						{
							type: "text_input",
							action_id: "ring",
							label: "指輪・紋章士",
							placeholder: "例: アルフォンスS or シグルド",
						},
						{
							type: "text_input",
							action_id: "skills",
							label: "スキル",
							placeholder: "例: 再移動+、師の導き → スキンシップ+（合計SP：2,750）",
						},
						{
							type: "text_input",
							action_id: "weapon",
							label: "武器",
							placeholder: "例: 護身の体術",
						},
						{
							type: "text_input",
							action_id: "other",
							label: "その他",
							placeholder: "例: ブーツ×1",
						},
						{
							type: "text_input",
							action_id: "stats_heading",
							label: "ステータス表の見出し",
							placeholder: "例: ステータス（内部Lv.39時）",
						},
						{
							type: "text_input",
							action_id: "stats_labels",
							label: "ステータス項目（カンマ区切り）",
							placeholder: "HP, 力, 魔力, 技, 速さ, 守備, 魔防, 幸運, 体格",
						},
						{
							type: "text_input",
							action_id: "stats_values",
							label: "ステータス数値（カンマ区切り）",
							placeholder: "47, 20, 7, 22, 32, 18, 21, 24, 10",
						},
						{
							type: "text_input",
							action_id: "comment",
							label: "解説・運用コメント",
							multiline: true,
							placeholder: "クラスチェンジや指輪の選び方などの解説を入力してください",
						},
						{
							type: "text_input",
							action_id: "tip",
							label: "補足メモ（下部のアイコン付き枠）",
							multiline: true,
							placeholder: "例: 紋章士の指輪をつけるなら、機動力が上がるシグルドの指輪が理想です。",
						},
					],
				},
				{
					type: "gadget",
					label: "ガジェット紹介カード",
					description: "製品画像・価格・スペック・良かった点/気になった点・Amazon/公式リンクを表示します（詳細項目は任意）",
					icon: "code",
					fields: [
						{
							type: "text_input",
							action_id: "name",
							label: "製品名",
							placeholder: "例: HHKB Professional HYBRID Type-S",
						},
						{
							type: "text_input",
							action_id: "category",
							label: "カテゴリ（省略時は「ガジェット」）",
							placeholder: "例: キーボード / ヘッドホン",
						},
						{
							type: "text_input",
							action_id: "maker",
							label: "メーカー",
							placeholder: "例: PFU / ソニー",
						},
						{
							type: "text_input",
							action_id: "price",
							label: "価格目安",
							placeholder: "例: 約36,850円",
						},
						{
							type: "media_picker",
							action_id: "image",
							label: "製品画像",
						},
						{
							type: "text_input",
							action_id: "rating",
							label: "評価（任意）",
							placeholder: "例: 評価 4.5 / 5",
						},
						{
							type: "text_input",
							action_id: "summary",
							label: "ひとこと紹介・おすすめポイント",
							multiline: true,
							placeholder: "製品の特徴や使ってみた感想を簡潔に入力してください",
						},
						{
							type: "text_input",
							action_id: "specs",
							label: "主要スペック（任意・1行1項目「項目: 値」）",
							multiline: true,
							placeholder: "接続: Bluetooth 5.2 / 有線\n重量: 約250g",
						},
						{
							type: "text_input",
							action_id: "pros",
							label: "良かった点（任意・改行区切り）",
							multiline: true,
							placeholder: "長時間の装着でも疲れにくい\nマルチポイント切り替えがスムーズ",
						},
						{
							type: "text_input",
							action_id: "cons",
							label: "気になった点（任意・改行区切り）",
							multiline: true,
							placeholder: "専用ケースがやや大きめ\n価格はやや高め",
						},
						{
							type: "text_input",
							action_id: "amazon_url",
							label: "Amazon URL",
							placeholder: "https://www.amazon.co.jp/...",
						},
						{
							type: "text_input",
							action_id: "official_url",
							label: "公式サイト URL",
							placeholder: "https://...",
						},
					],
				},
				{
					type: "toggle",
					label: "折りたたみ（トグル）",
					description: "目次と同じデザインのクリックで開閉する折りたたみ枠（FAQや補足手順向け）を挿入します",
					icon: "code",
					fields: [
						{
							type: "text_input",
							action_id: "title",
							label: "見出し",
							placeholder: "例: 詳細な実行ログ・補足手順を確認する",
						},
						{
							type: "text_input",
							action_id: "body",
							label: "本文（空行で段落分け）",
							multiline: true,
							placeholder: "クリックで展開したときに表示する内容を入力してください",
						},
						{
							type: "select",
							action_id: "default_open",
							label: "初期表示",
							options: [
								{ label: "最初は閉じる（既定）", value: "closed" },
								{ label: "最初から開く", value: "open" },
							],
						},
					],
				},
			],
		},
	});
}

export default createPlugin;
