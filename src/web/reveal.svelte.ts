import type { Snapshot } from "../shared/protocol.ts";
import { isConsensus } from "../shared/results.ts";

export const FLIP_MS = 500;
const STEP_MS = 70;
const LAST_FLIP_STARTS_MS = 600;

export const flipDelay = (index: number, count: number): number =>
	index * Math.min(STEP_MS, LAST_FLIP_STARTS_MS / count);

interface Options {
	readonly reducedMotion: () => boolean;
	readonly onCelebrate: () => void;
}

interface Seen {
	readonly round: number;
	readonly revealed: boolean;
	readonly consensus: boolean;
}

export class Reveal {
	stage: "hidden" | "flipping" | "shown" = $state("hidden");
	#seen: Seen | null = null;
	#timer: ReturnType<typeof setTimeout> | undefined;
	readonly #options: Options;

	constructor(options: Options) {
		this.#options = options;
	}

	/** Call when updates may have been missed, so a past reveal is not played as if it were live. */
	interrupt(): void {
		this.#seen = null;
	}

	update({ round, seats }: Snapshot): void {
		const before = this.#seen;
		const consensus = isConsensus(seats.flatMap(({ card }) => card ?? []));
		this.#seen = { round: round.number, revealed: round.revealed, consensus };
		if (!round.revealed) {
			clearTimeout(this.#timer);
			this.stage = "hidden";
		} else if (before?.round !== round.number) {
			clearTimeout(this.#timer);
			this.stage = "shown";
		} else if (!before.revealed) {
			this.#play(seats.filter(({ spectating }) => !spectating).length);
		} else if (this.stage === "shown" && consensus && !before.consensus) {
			this.#options.onCelebrate();
		}
	}

	#play(count: number): void {
		const finish = () => {
			this.stage = "shown";
			if (this.#seen?.consensus) {
				this.#options.onCelebrate();
			}
		};
		if (this.#options.reducedMotion()) {
			finish();
			return;
		}
		this.stage = "flipping";
		this.#timer = setTimeout(finish, flipDelay(count - 1, count) + FLIP_MS);
	}
}
