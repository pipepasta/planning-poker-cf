import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";
import { Identity } from "../../src/web/identity.svelte.ts";
import { RoomStore } from "../../src/web/room.svelte.ts";
import { FakeSocket, ME, snapshot } from "./fake-socket.ts";

let socket: FakeSocket;
let store: RoomStore;

beforeEach(() => {
	vi.useFakeTimers({ now: 1_000_000 });
	const identity = new Identity(() => null);
	identity.rename("ann");
	store = new RoomStore(identity, (events) => (socket = new FakeSocket(events)));
	store.start();
});
afterEach(() => {
	store.stop();
	vi.useRealTimers();
});

const state = (...args: Parameters<typeof snapshot>) =>
	socket.receive({ t: "state", now: Date.now(), room: snapshot(...args) });

it("shows a vote at once and sends it for the current round", () => {
	socket.join();
	store.vote("5");
	expect(store.myCard).toBe("5");
	expect(socket.commands.at(-1)).toEqual({ t: "vote", round: 1, card: "5" });
});

it("keeps showing the latest choice while an older one is confirmed", () => {
	socket.join();
	store.vote("5");
	store.vote("8");
	state({}, { voted: true, card: "5" });
	expect(store.myCard).toBe("8");
	state({}, { voted: true, card: "8" });
	expect(store.myCard).toBe("8");
	state({}, { voted: true, card: "3" });
	expect(store.myCard).toBe("3");
});

it("takes back a vote at once, even while an older choice is confirmed", () => {
	socket.join();
	store.vote("5");
	store.vote(null);
	expect(store.myCard).toBeUndefined();
	expect(socket.commands.at(-1)).toEqual({ t: "vote", round: 1, card: null });
	state({}, { voted: true, card: "5" });
	expect(store.myCard).toBeUndefined();
	state();
	state({}, { voted: true, card: "8" });
	expect(store.myCard).toBe("8");
});

it("shows the vote again when the reveal comes before it is taken back", () => {
	socket.join();
	state({}, { voted: true, card: "5" });
	store.vote(null);
	state({ round: { number: 1, revealed: true } }, { voted: true, card: "5" });
	expect(store.myCard).toBe("5");
});

it("forgets an unconfirmed vote when the round changes", () => {
	socket.join();
	store.vote("5");
	state({ round: { number: 2, revealed: false } });
	expect(store.myCard).toBeUndefined();
});

it("forgets an unconfirmed vote when it is rejected or the connection is lost", () => {
	socket.join();
	store.vote("5");
	socket.receive({ t: "rejected", reason: "invalid_card" });
	expect(store.myCard).toBeUndefined();
	store.vote("5");
	socket.drop();
	expect(store.myCard).toBeUndefined();
});

it("does not show a vote that could not be sent", () => {
	store.vote("5");
	expect(store.myCard).toBeUndefined();
});

it("keeps showing the room while reconnecting", () => {
	socket.join();
	socket.drop();
	expect(store.status.state).toBe("waiting");
	expect(store.room?.seats).toHaveLength(1);
});

it("measures time by the server's clock", () => {
	socket.open();
	socket.receive({ t: "state", now: Date.now() + 5000, room: snapshot() });
	expect(store.serverNow()).toBe(Date.now() + 5000);
});

it("shows a reaction for 2.5 seconds", () => {
	socket.join();
	socket.receive({ t: "reaction", id: "r1", from: ME, emoji: "👍" });
	expect(store.reactions).toEqual([{ id: "r1", from: ME, emoji: "👍" }]);
	vi.advanceTimersByTime(2500);
	expect(store.reactions).toEqual([]);
});

it("uses the new name right away and after reconnecting", () => {
	socket.join();
	expect(store.rename("Anna")).toBe(true);
	expect(socket.commands.at(-1)).toEqual({ t: "rename", name: "Anna" });
	socket.drop();
	vi.advanceTimersByTime(500);
	socket.open();
	expect(socket.commands).toMatchObject([{ t: "hello", name: "Anna" }]);
});

it("shows the role of the seat, and asks for the same role after reconnecting", () => {
	socket.join();
	store.setSpectating(true);
	expect(socket.commands.at(-1)).toEqual({ t: "setSpectating", spectating: true });
	expect(store.spectating).toBe(false);
	state({}, { spectating: true });
	expect(store.spectating).toBe(true);
	socket.drop();
	vi.advanceTimersByTime(500);
	socket.open();
	expect(socket.commands).toMatchObject([{ t: "hello", spectating: true }]);
});

it("gives up the seat when leaving", () => {
	socket.join();
	store.leave();
	expect(socket.commands.at(-1)).toEqual({ t: "leave" });
	expect(socket.closed).toBe(true);
});
