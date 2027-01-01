import { DurableObject } from "cloudflare:workers";
import type { InferOutput } from "valibot";
import { nullable, number, object, parse, string } from "valibot";
import { LIMITS } from "../shared/limits.ts";
import type { Command, ServerMessage } from "../shared/protocol.ts";
import { CLOSE, parseCommand, PING, PONG, PROTOCOL_VERSION, SeatId } from "../shared/protocol.ts";
import { networkOfRequest } from "./address.ts";
import type { Outcome, RoomState } from "./rules.ts";
import { apply, createRoom, join, nextDeadline, SeatKey, settle, view } from "./rules.ts";

const Attachment = object({ key: nullable(SeatKey), address: string(), seenAt: number() });
type Attachment = InferOutput<typeof Attachment>;

interface Allowance {
	messages: number;
	at: number;
}

const STATE = "state";

const attachmentOf = (ws: WebSocket): Attachment => parse(Attachment, ws.deserializeAttachment());

const send = (ws: WebSocket, message: ServerMessage): void => {
	if (ws.readyState === WebSocket.OPEN) {
		ws.send(JSON.stringify(message));
	}
};

const seatKeyOf = async (secret: string): Promise<SeatKey> => {
	const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(secret));
	return parse(SeatKey, new Uint8Array(hash).toHex());
};

const refuseVersion = (version: string | null): number | null => {
	const page = Number(version);
	if (page === PROTOCOL_VERSION) {
		return null;
	}
	return page > PROTOCOL_VERSION ? CLOSE.serverOutdated : CLOSE.pageOutdated;
};

export class Room extends DurableObject<Cloudflare.Env> {
	private state: RoomState | null;
	private alarmAt: number | null = null;
	private readonly allowances = new WeakMap<WebSocket, Allowance>();
	private readonly refused = new WeakSet<WebSocket>();

	constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
		super(ctx, env);
		this.state = ctx.storage.kv.get<RoomState>(STATE) ?? null;
		ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
	}

	override fetch(request: Request): Response {
		const { 0: client, 1: server } = new WebSocketPair();
		const address = networkOfRequest(request);
		const refusal =
			refuseVersion(new URL(request.url).searchParams.get("v")) ??
			(this.hasSpace(address) ? null : CLOSE.roomFull);
		if (refusal === null) {
			this.ctx.acceptWebSocket(server);
			server.serializeAttachment({ key: null, address, seenAt: Date.now() } satisfies Attachment);
		} else {
			// Browsers hide the status of a failed upgrade, so refuse with a close code.
			server.accept();
			server.close(refusal);
		}
		return new Response(null, { status: 101, webSocket: client });
	}

	override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
		// A closing client may still have messages on the way, so only skip sockets closed from here.
		if (this.refused.has(ws)) {
			return;
		}
		if (!this.takeAllowance(ws)) {
			this.refuse(ws, CLOSE.tooMany);
			return;
		}
		const command =
			typeof raw === "string" && raw.length <= LIMITS.messageLength ? parseCommand(raw) : null;
		if (!command) {
			this.refuse(ws, CLOSE.badMessage);
			return;
		}
		if (command.t === "hello") {
			await this.hello(ws, command);
		} else {
			await this.handle(ws, command);
		}
	}

	override async webSocketClose(ws: WebSocket, code: number): Promise<void> {
		console.log({ event: "closed", code, named: attachmentOf(ws).key !== null });
		await this.commit();
	}

	override async webSocketError(): Promise<void> {
		await this.commit();
	}

	override async alarm(): Promise<void> {
		this.alarmAt = null;
		await this.commit();
	}

	private async hello(ws: WebSocket, command: Extract<Command, { t: "hello" }>): Promise<void> {
		const key = await seatKeyOf(command.secret);
		const { address } = attachmentOf(ws);
		if (!this.state && !(await this.env.CREATE_LIMIT.limit({ key: address })).success) {
			this.refuse(ws, CLOSE.tooMany);
			return;
		}
		// Other messages may have arrived during the awaits above, so read everything again.
		const current = attachmentOf(ws).key;
		if (current !== null && current !== key) {
			this.refuse(ws, CLOSE.badMessage);
			return;
		}
		const now = Date.now();
		const isNew = !this.state;
		const outcome = join(
			this.state ?? createRoom(now),
			key,
			{
				id: parse(SeatId, crypto.randomUUID()),
				name: command.name,
				spectating: command.spectating,
			},
			now,
		);
		if (outcome.ok) {
			ws.serializeAttachment({ key, address, seenAt: now } satisfies Attachment);
			if (isNew) {
				console.log({ event: "room created" });
			}
		}
		await this.accept(ws, outcome);
	}

	private async handle(ws: WebSocket, command: Exclude<Command, { t: "hello" }>): Promise<void> {
		const attachment = attachmentOf(ws);
		const { key } = attachment;
		if (key === null || !this.state) {
			return;
		}
		const now = Date.now();
		ws.serializeAttachment({ ...attachment, seenAt: now } satisfies Attachment);
		if (command.t === "react") {
			this.react(key, command.emoji);
		} else if (command.t === "sync") {
			await this.commit(ws);
		} else {
			await this.accept(ws, apply(this.state, key, command, now));
		}
	}

	private async accept(ws: WebSocket, outcome: Outcome): Promise<void> {
		if (outcome.ok) {
			await this.commit(ws, outcome.state);
		} else if (outcome.reason === "room_full") {
			this.refuse(ws, CLOSE.roomFull);
		} else {
			send(ws, { t: "rejected", reason: outcome.reason });
		}
	}

	private react(key: SeatKey, emoji: string): void {
		const from = this.state?.seats.get(key)?.id;
		if (from === undefined) {
			return;
		}
		const id = crypto.randomUUID();
		for (const { ws } of this.members()) {
			send(ws, { t: "reaction", id, from, emoji });
		}
	}

	/** Nothing may await before the writes and sends below, or other events could interleave. */
	private async commit(sender?: WebSocket, changed = this.state): Promise<void> {
		if (!changed) {
			return;
		}
		const now = Date.now();
		const next = settle(changed, this.online(now), now);
		if (!next) {
			this.state = null;
			this.alarmAt = null;
			console.log({ event: "room deleted" });
			await this.ctx.storage.deleteAll();
			return;
		}
		const isChanged = next !== this.state;
		if (isChanged) {
			this.state = next;
			this.ctx.storage.kv.put(STATE, next);
		}
		const alarm = this.schedule(next, now);
		for (const { ws, key } of this.members()) {
			if (isChanged || ws === sender) {
				this.sendState(ws, next, key, now);
			}
		}
		await alarm;
	}

	private sendState(ws: WebSocket, state: RoomState, key: SeatKey, now: number): void {
		const room = view(state, key);
		if (room) {
			send(ws, { t: "state", now, room });
		} else {
			ws.close(1000);
		}
	}

	private async schedule(state: RoomState, now: number): Promise<void> {
		const deadline = nextDeadline(state, now);
		// A crash can cut every connection without an event, so always keep some alarm to notice it.
		const at = deadline ?? this.alarmAt ?? now + LIMITS.roomMs;
		if (at !== this.alarmAt) {
			this.alarmAt = at;
			await this.ctx.storage.setAlarm(at);
		}
	}

	private refuse(ws: WebSocket, code: number): void {
		this.refused.add(ws);
		ws.close(code);
	}

	private members(): Array<{ ws: WebSocket; key: SeatKey }> {
		return this.ctx.getWebSockets().flatMap((ws) => {
			const { key } = attachmentOf(ws);
			return key !== null && ws.readyState === WebSocket.OPEN ? [{ ws, key }] : [];
		});
	}

	private online(now: number): Set<SeatKey> {
		const answering = this.members().filter(({ ws }) => this.isAnswering(ws, now));
		return new Set(answering.map(({ key }) => key));
	}

	private isAnswering(ws: WebSocket, now: number): boolean {
		const { key, seenAt } = attachmentOf(ws);
		if (key === null) {
			return now - seenAt < LIMITS.helloMs;
		}
		const pingedAt = this.ctx.getWebSocketAutoResponseTimestamp(ws)?.getTime() ?? 0;
		return now - Math.max(pingedAt, seenAt) < LIMITS.silentMs;
	}

	private hasSpace(address: string): boolean {
		// Includes sockets whose peer never finishes the close handshake.
		const held = this.ctx.getWebSockets();
		if (held.length >= LIMITS.heldSockets) {
			return false;
		}
		const isCrowded = (sockets: ReadonlyArray<WebSocket>) =>
			sockets.filter((ws) => ws.readyState === WebSocket.OPEN).length >= LIMITS.sockets ||
			sockets.filter((ws) => attachmentOf(ws).address === address).length >=
				LIMITS.socketsPerAddress;
		if (!isCrowded(held)) {
			return true;
		}
		const now = Date.now();
		const unused = new Set(
			held.filter((ws) => ws.readyState === WebSocket.OPEN && !this.isAnswering(ws, now)),
		);
		for (const ws of unused) {
			this.refuse(ws, CLOSE.idle);
		}
		return !isCrowded(held.filter((ws) => !unused.has(ws)));
	}

	private takeAllowance(ws: WebSocket): boolean {
		const now = Date.now();
		const last = this.allowances.get(ws) ?? { messages: LIMITS.messageBurst, at: now };
		const refill = ((now - last.at) / 1000) * LIMITS.messagesPerSecond;
		const messages = Math.min(LIMITS.messageBurst, last.messages + refill) - 1;
		this.allowances.set(ws, { messages, at: now });
		return messages >= 0;
	}
}
