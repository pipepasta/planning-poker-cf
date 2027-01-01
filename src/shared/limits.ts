const SECOND = 1000;
const MINUTE = 60 * SECOND;

export const LIMITS = {
	nameLength: 24,
	seats: 30,
	/** How long the automatic reveal waits for someone who lost their connection. */
	graceMs: 15 * SECOND,
	/** How long a seat without a vote is kept after its owner disconnects. */
	seatMs: 10 * MINUTE,
	/** How long a room is kept after the last person disconnects. */
	roomMs: 8 * 60 * MINUTE,
} as const;
