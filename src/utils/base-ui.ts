/**
 * Client-side UI behaviors for Base.astro (scroll-to-top, theme switcher,
 * header search/menu panels, and compact sticky header state).
 */
export function initBaseUi(): void {
	// Footer scroll-to-top button
	document.querySelectorAll<HTMLButtonElement | HTMLAnchorElement>("[data-scroll-top]").forEach((btn) => {
		btn.addEventListener("click", (e) => {
			e.preventDefault();
			const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
			window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
		});
	});

	// Theme switcher
	const themeBtns = document.querySelectorAll<HTMLButtonElement>(".theme-btn");
	const root = document.documentElement;

	function setCookie(name: string, value: string, maxAge = 31536000) {
		const secure = location.protocol === "https:" ? "; Secure" : "";
		if (value === "") {
			document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax${secure}`;
		} else {
			document.cookie = `${name}=${value}; path=/; max-age=${maxAge}; SameSite=Lax${secure}`;
		}
	}

	function updateActiveBtn(theme: string) {
		themeBtns.forEach((btn) => {
			const active = btn.dataset.theme === theme;
			btn.classList.toggle("active", active);
			btn.setAttribute("aria-pressed", String(active));
		});
	}

	function setTheme(theme: string) {
		if (theme === "system") {
			setCookie("theme", "");
			root.classList.remove("light", "dark");
		} else {
			setCookie("theme", theme);
			root.classList.remove("light", "dark");
			root.classList.add(theme);
		}
		updateActiveBtn(theme);
	}

	function getStoredTheme(): string {
		const row = document.cookie.split("; ").find((item) => item.startsWith("theme="));
		return row?.slice(6) || "system";
	}

	setTheme(getStoredTheme());
	themeBtns.forEach((btn) => {
		btn.addEventListener("click", () => {
			setTheme(btn.dataset.theme || "system");
		});
	});

	// Header dropdown panels (Search & Menu)
	const searchToggleBtn = document.getElementById("search-toggle-btn");
	const menuToggleBtn = document.getElementById("menu-toggle-btn");
	const searchPanel = document.getElementById("header-search-panel");
	const menuPanel = document.getElementById("header-menu-panel");
	const searchInput = document.getElementById("header-search-input") as HTMLInputElement | null;
	const backdrop = document.getElementById("header-backdrop");

	function closeAllPanels() {
		searchPanel?.setAttribute("hidden", "");
		searchPanel?.setAttribute("aria-hidden", "true");
		menuPanel?.setAttribute("hidden", "");
		menuPanel?.setAttribute("aria-hidden", "true");
		searchToggleBtn?.setAttribute("aria-expanded", "false");
		menuToggleBtn?.setAttribute("aria-expanded", "false");
		backdrop?.setAttribute("hidden", "");
		document.body.style.overflow = "";
	}

	function togglePanel(type: "search" | "menu") {
		const isSearch = type === "search";
		const targetPanel = isSearch ? searchPanel : menuPanel;
		const targetBtn = isSearch ? searchToggleBtn : menuToggleBtn;
		const isAlreadyOpen = targetPanel && !targetPanel.hasAttribute("hidden");

		closeAllPanels();

		if (!isAlreadyOpen && targetPanel && targetBtn) {
			targetPanel.removeAttribute("hidden");
			targetPanel.setAttribute("aria-hidden", "false");
			targetBtn.setAttribute("aria-expanded", "true");
			backdrop?.removeAttribute("hidden");
			document.body.style.overflow = "hidden";
			if (isSearch && searchInput) {
				setTimeout(() => searchInput.focus(), 10);
			}
		}
	}

	searchToggleBtn?.addEventListener("click", () => togglePanel("search"));
	menuToggleBtn?.addEventListener("click", () => togglePanel("menu"));
	backdrop?.addEventListener("click", closeAllPanels);
	window.addEventListener("keydown", (e) => {
		if (e.isComposing) return;

		if (e.key === "Escape") {
			const isPanelOpen =
				(searchPanel && !searchPanel.hasAttribute("hidden")) ||
				(menuPanel && !menuPanel.hasAttribute("hidden"));
			if (isPanelOpen) {
				closeAllPanels();
			}
			return;
		}

		const isCtrlOrCmdK =
			(e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k";
		if (isCtrlOrCmdK) {
			e.preventDefault();
			togglePanel("search");
			return;
		}

		const target = e.target;
		const isEditable =
			target instanceof HTMLElement &&
			(target.isContentEditable ||
				target.tagName === "INPUT" ||
				target.tagName === "TEXTAREA" ||
				target.tagName === "SELECT");
		if (!isEditable && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === "/") {
			e.preventDefault();
			if (searchPanel?.hasAttribute("hidden")) {
				togglePanel("search");
			} else {
				searchInput?.focus();
			}
		}
	});

	// Compact sticky header on scroll
	const siteHeader = document.querySelector(".site-header");
	function updateHeaderScroll() {
		if (!siteHeader) return;
		siteHeader.classList.toggle("is-scrolled", window.scrollY > 20);
	}
	updateHeaderScroll();
	window.addEventListener("scroll", updateHeaderScroll, { passive: true });
}
