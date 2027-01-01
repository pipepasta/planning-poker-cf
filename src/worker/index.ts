import { env, exports } from "cloudflare:workers";
import type { RoomId } from "../shared/protocol.ts";
import { parseRoomId } from "../shared/protocol.ts";
import { networkOfRequest } from "./address.ts";

export { Room } from "./room.ts";

const ROOM_SOCKET = /^\/api\/rooms\/([^/]+)\/ws$/;

const roomIdFrom = (url: string): RoomId | null => {
	const segment = ROOM_SOCKET.exec(new URL(url).pathname)?.[1];
	if (segment === undefined) {
		return null;
	}
	try {
		return parseRoomId(decodeURIComponent(segment));
	} catch {
		return null;
	}
};

export default {
	async fetch(request) {
		const roomId = roomIdFrom(request.url);
		if (roomId === null) {
			return new Response("Not found", { status: 404 });
		}
		if (request.headers.get("Upgrade") !== "websocket") {
			return new Response("Expected a WebSocket", { status: 426 });
		}
		const { success } = await env.JOIN_LIMIT.limit({ key: networkOfRequest(request) });
		if (!success) {
			return new Response("Too many connections", { status: 429 });
		}
		return exports.Room.getByName(roomId, { locationHint: "apac-ne" }).fetch(request);
	},
} satisfies ExportedHandler;
