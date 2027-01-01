import { DurableObject } from "cloudflare:workers";
import type { ServerMessage } from "../shared/protocol.ts";
import { PING, PONG } from "../shared/protocol.ts";

export class Room extends DurableObject {
	constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
		super(ctx, env);
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
	}

	override fetch(): Response {
		const { 0: client, 1: server } = new WebSocketPair();
		this.ctx.acceptWebSocket(server);
		this.announce();
		return new Response(null, { status: 101, webSocket: client });
	}

	override webSocketClose(ws: WebSocket): void {
		ws.close();
		this.announce();
	}

	private announce(): void {
		const open = this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
		const message: ServerMessage = { t: "online", count: open.length };
		for (const ws of open) {
			ws.send(JSON.stringify(message));
		}
	}
}
