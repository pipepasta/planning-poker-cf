import { prefersReducedMotion } from "svelte/motion";
import type { Theme } from "./identity.svelte.ts";

const COLORS: Record<Theme, Array<string>> = {
	pink: ["#ff99cc", "#ffcce6", "#d6478f"],
	blue: ["#99ccff", "#cce6ff", "#478fd6"],
	green: ["#99ff99", "#ccffcc", "#47b847"],
	purple: ["#cc99ff", "#e6ccff", "#8f47d6"],
	orange: ["#ffcc99", "#ffe6cc", "#d68f47"],
};
const MACARONI = "#f5b82e";

export const celebrate = async (theme: Theme): Promise<void> => {
	if (prefersReducedMotion.current) {
		return;
	}
	const { default: confetti } = await import("canvas-confetti");
	const burst = { colors: [...COLORS[theme], MACARONI], ticks: 120, zIndex: 50 };
	await Promise.all([
		confetti({ ...burst, particleCount: 70, spread: 70, angle: 60, origin: { x: 0, y: 0.6 } }),
		confetti({ ...burst, particleCount: 70, spread: 70, angle: 120, origin: { x: 1, y: 0.6 } }),
	]);
};
