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
