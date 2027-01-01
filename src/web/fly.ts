import { prefersReducedMotion } from "svelte/motion";

/** Sends a copy of a card from the hand to the person's own seat. */
export const flyToSeat = (card: HTMLElement): void => {
	const seat = document.querySelector("[data-my-card]");
	if (!seat || prefersReducedMotion.current) {
		return;
	}
	const from = card.getBoundingClientRect();
	const to = seat.getBoundingClientRect();
	const width = card.offsetWidth;
	const height = card.offsetHeight;
	const copy = document.createElement("div");
	copy.textContent = card.dataset["label"] ?? "";
	copy.ariaHidden = "true";
	copy.className =
		"pointer-events-none fixed z-50 flex items-center justify-center rounded-lg bg-primary text-2xl font-semibold text-primary-foreground shadow-lg";
	Object.assign(copy.style, {
		left: `${from.x + (from.width - width) / 2}px`,
		top: `${from.y + (from.height - height) / 2}px`,
		width: `${width}px`,
		height: `${height}px`,
	});
	document.body.append(copy);
	const x = to.x + to.width / 2 - (from.x + from.width / 2);
	const y = to.y + to.height / 2 - (from.y + from.height / 2);
	const scale = to.width / width;
	const flight = copy.animate(
		[
			{ transform: "none", opacity: 1 },
			{ transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 1, offset: 0.85 },
			{ transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 0 },
		],
		{ duration: 350, easing: "cubic-bezier(0.3, 0.7, 0.3, 1)" },
	);
	flight.onfinish = () => copy.remove();
	flight.oncancel = () => copy.remove();
};
