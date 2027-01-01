import type { InferOutput } from "valibot";
import { brand, normalize, pipe, regex, safeParse, string } from "valibot";

const RoomId = pipe(string(), normalize("NFC"), regex(/^[\p{L}\p{N}_-]{1,12}$/u), brand("RoomId"));
export type RoomId = InferOutput<typeof RoomId>;

/** Takes a decoded path segment. Returns null when it cannot name a room. */
export const parseRoomId = (raw: string): RoomId | null => {
	const result = safeParse(RoomId, raw);
	return result.success ? result.output : null;
};

export interface ServerMessage {
	t: "online";
	count: number;
}

export const PING = "ping";
export const PONG = "pong";
