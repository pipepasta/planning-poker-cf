// Runs before the first paint so the page never flashes the default theme.
try {
	const theme = localStorage.getItem("poker.theme");
	if (theme) {
		document.documentElement.dataset.theme = theme;
	}
} catch {
	// Storage is blocked, so keep the default.
}
