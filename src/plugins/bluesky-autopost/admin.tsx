import React from "react";
import { PriorityHashtagsAdmin } from "../priority-hashtags-admin";

function BlueskyPriorityTagsPage() {
	return (
		<PriorityHashtagsAdmin
			pluginId="breeze-bluesky-autopost"
			serviceName="Bluesky自動投稿"
		/>
	);
}

export const pages = {
	"/tags": BlueskyPriorityTagsPage,
};
