import type { RoomId } from "../shared/protocol.ts";
import { parseRoomId } from "../shared/protocol.ts";

// 32 characters without the look-alikes 0, 1, l and o.
const ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

export const createRoomId = (): RoomId => {
	const bytes = crypto.getRandomValues(new Uint8Array(8));
	const id = parseRoomId(Array.from(bytes, (byte) => ALPHABET.charAt(byte % 32)).join(""));
	if (id === null) {
		throw new Error("The alphabet has a character room IDs do not allow");
	}
	return id;
};
