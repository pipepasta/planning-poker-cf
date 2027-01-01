import type { Card, DeckId } from "../shared/deck.ts";
import type { Command, SeatId, SeatView, ServerMessage, Snapshot } from "../shared/protocol.ts";
import { PROTOCOL_VERSION } from "../shared/protocol.ts";
import type { MetricId } from "../shared/results.ts";
import type { OpenSocket, Status } from "./connection.ts";
import { Connection } from "./connection.ts";
import type { Identity } from "./identity.svelte.ts";

const REACTION_MS = 2500;

export interface Reaction {
	readonly id: string;
	readonly from: SeatId;
	readonly emoji: string;
}

interface PendingVote {
	readonly round: number;
	readonly card: Card | null;
}

export const roomSocket =
	(roomId: string): OpenSocket =>
	({ opened, received, closed }) => {
		const path = `/api/rooms/${encodeURIComponent(roomId)}/ws?v=${PROTOCOL_VERSION}`;
		const socket = new WebSocket(path);
		socket.addEventListener("open", opened);
		socket.addEventListener("message", ({ data }: MessageEvent<string>) => received(data));
		socket.addEventListener("close", ({ code }) => closed(code));
		return socket;
	};

export class RoomStore {
	status: Status = $state.raw({ state: "connecting" });
	room: Snapshot | null = $state.raw(null);
	reactions: ReadonlyArray<Reaction> = $state.raw([]);
	#pending: PendingVote | null = $state.raw(null);
	#clockOffset = $state(0);
	readonly #identity: Identity;
	readonly #connection: Connection;

	constructor(identity: Identity, openSocket: OpenSocket) {
		this.#identity = identity;
		this.#connection = new Connection({
			openSocket,
			hello: () => ({
				t: "hello",
				secret: identity.secret,
				name: identity.name ?? "Guest",
				spectating: identity.spectating,
			}),
			onMessage: (message) => this.#receive(message),
			onStatus: (status) => {
				this.status = status;
				if (status.state !== "open") {
					this.#pending = null;
				}
			},
		});
	}

	get myCard(): Card | undefined {
		return this.#pending ? (this.#pending.card ?? undefined) : this.#confirmedCard;
	}

	get #confirmedCard(): Card | undefined {
		return this.#mySeat?.card;
	}

	get spectating(): boolean {
		return this.#mySeat?.spectating ?? this.#identity.spectating;
	}

	get #mySeat(): SeatView | undefined {
		return this.room?.seats.find(({ id }) => id === this.room?.me);
	}

	serverNow(): number {
		return Date.now() + this.#clockOffset;
	}

	start(): void {
		this.#connection.start();
	}

	stop(): void {
		this.#connection.stop();
	}

	wake(): void {
		this.#connection.wake();
	}

	leave(): void {
		this.#connection.send({ t: "leave" });
		this.#connection.stop();
	}

	/** Null takes the vote back. */
	vote(card: Card | null): void {
		const round = this.#round;
		if (this.#connection.send({ t: "vote", round, card })) {
			this.#pending = { round, card };
		}
	}

	reveal(): void {
		this.#connection.send({ t: "reveal", round: this.#round });
	}

	nextRound(): void {
		this.#connection.send({ t: "nextRound", round: this.#round });
	}

	setDeck(deck: DeckId): void {
		this.#connection.send({ t: "setDeck", round: this.#round, deck });
	}

	setMetric(metric: MetricId): void {
		this.#connection.send({ t: "setMetric", metric });
	}

	timer(action: Extract<Command, { t: "timer" }>["action"]): void {
		this.#connection.send({ t: "timer", action });
	}

	react(emoji: string): void {
		this.#connection.send({ t: "react", emoji });
	}

	rename(raw: string): boolean {
		if (!this.#identity.rename(raw)) {
			return false;
		}
		if (this.#identity.name !== null) {
			this.#connection.send({ t: "rename", name: this.#identity.name });
		}
		return true;
	}

	setSpectating(spectating: boolean): void {
		if (this.#connection.send({ t: "setSpectating", spectating })) {
			this.#identity.spectating = spectating;
		}
	}

	get #round(): number {
		return this.room?.round.number ?? 1;
	}

	#isSettled({ round, card }: PendingVote, { number, revealed }: Snapshot["round"]): boolean {
		return (
			round !== number ||
			card === (this.#confirmedCard ?? null) ||
			// The reveal came first, so the vote stays.
			(card === null && revealed)
		);
	}

	#receive(message: ServerMessage): void {
		switch (message.t) {
			case "state":
				this.#clockOffset = message.now - Date.now();
				this.room = message.room;
				if (this.#pending && this.#isSettled(this.#pending, message.room.round)) {
					this.#pending = null;
				}
				break;
			case "reaction": {
				const { id, from, emoji } = message;
				this.reactions = [...this.reactions, { id, from, emoji }];
				setTimeout(() => {
					this.reactions = this.reactions.filter((reaction) => reaction.id !== id);
				}, REACTION_MS);
				break;
			}
			case "rejected":
				this.#pending = null;
				break;
		}
	}
}
