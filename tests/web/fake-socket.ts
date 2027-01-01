import { parse } from "valibot";
import type { Command, ServerMessage, Snapshot } from "../../src/shared/protocol.ts";
import { SeatId } from "../../src/shared/protocol.ts";
import type { Socket, SocketEvents } from "../../src/web/connection.ts";

const toCommand: (text: string) => Command = JSON.parse;

export const ME = parse(SeatId, "me");

export class FakeSocket implements Socket {
	readonly sent: Array<string> = [];
	closed = false;

	constructor(private readonly events: SocketEvents) {}

	send(data: string) {
		this.sent.push(data);
	}
	close() {
		this.closed = true;
	}
	get commands(): Array<Command> {
		return this.sent.filter((text) => text.startsWith("{")).map((text) => toCommand(text));
	}
	get pings() {
		return this.sent.filter((text) => text === "ping").length;
	}
	open() {
		this.events.opened();
	}
	receive(message: ServerMessage | "pong") {
		this.events.received(typeof message === "string" ? message : JSON.stringify(message));
	}
	drop(code = 1006) {
		this.events.closed(code);
	}
	join(room: Snapshot = snapshot()) {
		this.open();
		this.receive({ t: "state", now: Date.now(), room });
	}
}

const SEAT = { id: ME, name: "ann", away: false, spectating: false, voted: false };

export const snapshot = (
	changes: Partial<Snapshot> = {},
	mine: Partial<Snapshot["seats"][number]> = {},
): Snapshot => ({
	deck: "fibonacci",
	metric: "scrum",
	timer: { runningSince: 0, accumulatedMs: 0 },
	round: { number: 1, revealed: false },
	me: ME,
	seats: [{ ...SEAT, ...mine }],
	...changes,
});
