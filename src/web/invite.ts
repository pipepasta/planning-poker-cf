import { toasts } from "./toasts.svelte.ts";

export const copyLink = async (): Promise<boolean> => {
	try {
		await navigator.clipboard.writeText(location.href);
	} catch {
		toasts.show("Could not copy the link");
		return false;
	}
	toasts.show("Link copied");
	return true;
};

/** Opens the share sheet on touch devices, where pasting a link is the harder way. */
export const invite = async (): Promise<void> => {
	if (!("share" in navigator) || !matchMedia("(pointer: coarse)").matches) {
		await copyLink();
		return;
	}
	try {
		await navigator.share({ title: document.title, url: location.href });
	} catch (error) {
		const dismissed = String(error).startsWith("AbortError");
		if (!dismissed) {
			await copyLink();
		}
	}
};
