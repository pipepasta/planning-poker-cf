const SECOND = 1000;
const MINUTE = 60 * SECOND;

export const LIMITS = {
	nameLength: 24,
	seats: 30,
	sockets: 100,
	socketsPerAddress: 60,
	heldSockets: 200,
	messageLength: 1024,
	messageBurst: 20,
	messagesPerSecond: 5,
	helloMs: 10 * SECOND,
	silentMs: 150 * SECOND,
	graceMs: 15 * SECOND,
	seatMs: 10 * MINUTE,
	roomMs: 8 * 60 * MINUTE,
} as const;
