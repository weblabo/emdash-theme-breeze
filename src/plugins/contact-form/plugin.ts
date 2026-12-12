import { definePlugin } from "emdash";
import {
	DEFAULT_CONTACT_FORM_CONFIG,
	bulkUpdateContactSubmissionStatus,
	deleteContactFormConfig,
	deleteContactSubmissions,
	getContactFormConfig,
	listContactForms,
	listContactSubmissions,
	saveContactFormConfig,
	updateContactSubmissionStatus,
} from "../../utils/contact";

export function createPlugin() {
	return definePlugin({
		id: "breeze-contact",
		version: "0.2.0",
		admin: {
			entry: "./admin.tsx",
			pages: [{ path: "/form", label: "フォーム管理", icon: "mail" }],
		},
		routes: {
			forms: {
				permission: "plugins:manage",
				methods: ["GET", "POST", "PUT", "DELETE"],
				handler: async (routeCtx) => {
					const method = routeCtx.request.method.toUpperCase();
					if (method === "GET") {
						const forms = await listContactForms();
						return { forms, defaults: DEFAULT_CONTACT_FORM_CONFIG };
					}

					const body =
						routeCtx.input && typeof routeCtx.input === "object"
							? (routeCtx.input as {
									action?: string;
									id?: string;
									form?: unknown;
									config?: unknown;
								})
							: ((await routeCtx.request.json().catch(() => ({}))) as {
									action?: string;
									id?: string;
									form?: unknown;
									config?: unknown;
								});

					try {
						if (method === "DELETE" || body.action === "delete") {
							const id = String(
								body.id ?? new URL(routeCtx.request.url).searchParams.get("id") ?? "",
							);
							if (!id) {
								return { ok: false, error: "削除するフォームIDが指定されていません。" };
							}
							await deleteContactFormConfig(id);
							const forms = await listContactForms();
							return { ok: true, forms, defaults: DEFAULT_CONTACT_FORM_CONFIG };
						}

						const nextForm = body.form ?? body.config ?? body;
						const saved = await saveContactFormConfig(nextForm);
						const forms = await listContactForms();
						return { ok: true, form: saved, forms, defaults: DEFAULT_CONTACT_FORM_CONFIG };
					} catch (err) {
						return {
							ok: false,
							error:
								err instanceof Error
									? err.message
									: "フォーム設定の保存・削除中にエラーが発生しました。",
						};
					}
				},
			},
			config: {
				permission: "plugins:manage",
				methods: ["GET", "POST", "PUT"],
				handler: async (routeCtx) => {
					const method = routeCtx.request.method.toUpperCase();
					if (method === "GET") {
						const config = await getContactFormConfig();
						return { config, defaults: DEFAULT_CONTACT_FORM_CONFIG };
					}
					const body =
						routeCtx.input && typeof routeCtx.input === "object"
							? (routeCtx.input as { config?: unknown })
							: ((await routeCtx.request.json().catch(() => ({}))) as {
									config?: unknown;
								});
					const saved = await saveContactFormConfig(body.config ?? body);
					return { config: saved, defaults: DEFAULT_CONTACT_FORM_CONFIG };
				},
			},
			submissions: {
				permission: "plugins:manage",
				methods: ["GET", "POST"],
				handler: async (routeCtx) => {
					const method = routeCtx.request.method.toUpperCase();
					const url = new URL(routeCtx.request.url);
					const formId = url.searchParams.get("formId") || undefined;

					if (method === "GET") {
						const items = await listContactSubmissions({ formId, limit: 100 });
						return { items };
					}

					const body =
						routeCtx.input && typeof routeCtx.input === "object"
							? (routeCtx.input as {
									action?: string;
									id?: string;
									ids?: string[];
									status?: string;
									formId?: string;
								})
							: ((await routeCtx.request.json().catch(() => ({}))) as {
									action?: string;
									id?: string;
									ids?: string[];
									status?: string;
									formId?: string;
								});

					const validStatus =
						body.status === "new" ||
						body.status === "replied" ||
						body.status === "archived"
							? body.status
							: null;

					if (body.action === "delete") {
						const targetIds = Array.isArray(body.ids)
							? body.ids
							: body.id
								? [body.id]
								: [];
						await deleteContactSubmissions(targetIds);
					} else if (body.action === "bulk_status" && validStatus) {
						const targetIds = Array.isArray(body.ids) ? body.ids : [];
						await bulkUpdateContactSubmissionStatus(targetIds, validStatus);
					} else if (body.id && validStatus) {
						await updateContactSubmissionStatus(body.id, validStatus);
					}

					const items = await listContactSubmissions({
						formId: body.formId || formId,
						limit: 100,
					});
					return { items };
				},
			},
		},
	});
}
