import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { Card } from "../../src/shared/deck.ts";
import type { Snapshot } from "../../src/shared/protocol.ts";
import { FLIP_MS, flipDelay, Reveal } from "../../src/web/reveal.svelte.ts";
import { snapshot } from "./fake-socket.ts";

const room = (number: number, revealed: boolean, ...cards: Array<Card>): Snapshot => {
	const [seat] = snapshot().seats;
	if (!seat) {
		throw new Error("The sample room has no seat");
	}
	return snapshot({
		round: { number, revealed },
		seats: cards.map((card) => ({ ...seat, voted: true, ...(revealed && { card }) })),
	});
};

let reduced: boolean;
let celebrations: number;
let reveal: Reveal;
beforeEach(() => {
	vi.useFakeTimers();
	reduced = false;
	celebrations = 0;
	reveal = new Reveal({ reducedMotion: () => reduced, onCelebrate: () => celebrations++ });
});
afterEach(() => {
	vi.useRealTimers();
});

describe("someone who was watching", () => {
	it("sees the cards turn, then the result, then the celebration", () => {
		reveal.update(room(1, false, "5", "5"));
		expect(reveal.stage).toBe("hidden");
		reveal.update(room(1, true, "5", "5"));
		expect(reveal.stage).toBe("flipping");
		vi.advanceTimersByTime(flipDelay(1, 2) + FLIP_MS - 1);
		expect(reveal.stage).toBe("flipping");
		expect(celebrations).toBe(0);
		vi.advanceTimersByTime(1);
		expect(reveal.stage).toBe("shown");
		expect(celebrations).toBe(1);
	});

	it("does not celebrate without consensus, until a changed vote brings it", () => {
		reveal.update(room(1, false, "5", "8"));
		reveal.update(room(1, true, "5", "8"));
		vi.advanceTimersByTime(2000);
		expect(celebrations).toBe(0);
		reveal.update(room(1, true, "5", "5"));
		reveal.update(room(1, true, "5", "5"));
		expect(celebrations).toBe(1);
	});

	it("skips the rest when the next round starts during the reveal", () => {
		reveal.update(room(1, false, "5", "5"));
		reveal.update(room(1, true, "5", "5"));
		reveal.update(room(2, false));
		expect(reveal.stage).toBe("hidden");
		vi.advanceTimersByTime(2000);
		expect(reveal.stage).toBe("hidden");
		expect(celebrations).toBe(0);
	});

	it("does not start over when something else changes during the reveal", () => {
		reveal.update(room(1, false, "5", "8"));
		reveal.update(room(1, true, "5", "8"));
		vi.advanceTimersByTime(300);
		reveal.update(room(1, true, "5", "5"));
		vi.advanceTimersByTime(flipDelay(1, 2) + FLIP_MS - 300);
		expect(reveal.stage).toBe("shown");
		expect(celebrations).toBe(1);
	});
});

describe("someone who was not watching", () => {
	it("sees the result at once when joining after the reveal", () => {
		reveal.update(room(1, true, "5", "5"));
		expect(reveal.stage).toBe("shown");
		expect(celebrations).toBe(0);
	});

	it("sees the result at once when it was revealed while they were disconnected", () => {
		reveal.update(room(1, false, "5", "5"));
		reveal.interrupt();
		reveal.update(room(1, true, "5", "5"));
		expect(reveal.stage).toBe("shown");
		expect(celebrations).toBe(0);
	});
});

it("shows the result at once to people who prefer less motion", () => {
	reduced = true;
	reveal.update(room(1, false, "5", "5"));
	reveal.update(room(1, true, "5", "5"));
	expect(reveal.stage).toBe("shown");
});

it.each([2, 5, 10, 30])("takes at most 1.2 seconds with %i people", (count) => {
	expect(flipDelay(count - 1, count) + FLIP_MS).toBeLessThanOrEqual(1200);
});
