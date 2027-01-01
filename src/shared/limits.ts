const SECOND = 1000;
const MINUTE = 60 * SECOND;

export const LIMITS = {
	nameLength: 24,
	seats: 30,
	graceMs: 15 * SECOND,
	seatMs: 10 * MINUTE,
	roomMs: 8 * 60 * MINUTE,
} as const;
