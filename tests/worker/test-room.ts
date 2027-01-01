import { parse } from "valibot";
import type { Card } from "../../src/shared/deck.ts";
import type { RoomCommand } from "../../src/shared/protocol.ts";
import { SeatId } from "../../src/shared/protocol.ts";
import type { Outcome, RoomState } from "../../src/worker/rules.ts";
import { apply, createRoom, join, SeatKey, settle } from "../../src/worker/rules.ts";

export const key = (name: string) => parse(SeatKey, `key-${name}`);
export const ann = key("ann");
export const bob = key("bob");
export const cat = key("cat");

export const accepted = (outcome: Outcome): RoomState => {
	if (!outcome.ok) {
		throw new Error(`Refused: ${outcome.reason}`);
	}
	return outcome.state;
};

export class TestRoom {
	now = 1_000_000;
	online = new Set<SeatKey>();
	state: RoomState | null = createRoom(this.now);

	get room(): RoomState {
		if (!this.state) {
			throw new Error("The room was deleted");
		}
		return this.state;
	}
	join(...keys: Array<SeatKey>) {
		for (const who of keys) {
			this.online.add(who);
			this.state = accepted(
				join(this.room, who, { id: parse(SeatId, `id-${who}`), name: who.slice(4) }, this.now),
			);
			this.settle();
		}
	}
	drop(...keys: Array<SeatKey>) {
		for (const who of keys) {
			this.online.delete(who);
		}
		this.settle();
	}
	send(who: SeatKey, command: RoomCommand) {
		this.state = accepted(apply(this.room, who, command, this.now));
		this.settle();
	}
	vote(who: SeatKey, card: Card | null) {
		this.send(who, { t: "vote", round: this.room.round.number, card });
	}
	wait(ms: number) {
		this.now += ms;
		this.settle();
	}
	settle() {
		this.state = settle(this.room, this.online, this.now);
	}
	get revealed() {
		return this.room.round.revealedAt !== null;
	}
}
