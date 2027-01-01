import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { exports } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import type { Command, ServerMessage, Snapshot } from "../../src/shared/protocol.ts";
import { CLOSE, PROTOCOL_VERSION } from "../../src/shared/protocol.ts";
import type { RoomState } from "../../src/worker/rules.ts";

const MINUTE = 60_000;
let lastAddress = 0;
const newAddress = () => `198.51.100.${++lastAddress}`;
const roomPath = (id: string, version: number | string = PROTOCOL_VERSION) =>
	`/api/rooms/${encodeURIComponent(id)}/ws?v=${version}`;
const roomObject = (id: string) => exports.Room.getByName(id);

const request = (path: string, headers: Record<string, string>) =>
	exports.default.fetch(`https://poker.test${path}`, { headers });

class Client {
	readonly messages: Array<ServerMessage> = [];
	readonly texts: Array<string> = [];
	closed: number | undefined;

	private constructor(readonly ws: WebSocket) {
		ws.addEventListener("message", ({ data }) => {
			const text = String(data);
			this.texts.push(text);
			if (text.startsWith("{")) {
				this.messages.push(JSON.parse(text));
			}
		});
		ws.addEventListener("close", ({ code }) => {
			this.closed = code;
		});
		ws.accept();
	}

	static async open(path: string, address = newAddress()) {
		const response = await request(path, { Upgrade: "websocket", "CF-Connecting-IP": address });
		if (!response.webSocket) {
			throw new Error(`No WebSocket, status ${response.status}`);
		}
		return new Client(response.webSocket);
	}

	static async join(room: string, name: string, address?: string, spectating = false) {
		const client = await Client.open(roomPath(room), address);
		client.hello(name, spectating);
		await client.until(({ seats }) => seats.some((seat) => seat.name === name));
		return client;
	}

	hello(name: string, spectating = false) {
		this.send({ t: "hello", secret: name.padEnd(22, "_"), name, spectating });
	}
	send(command: Command) {
		this.ws.send(JSON.stringify(command));
	}
	get room(): Snapshot {
		const state = this.messages.findLast((message) => message.t === "state");
		if (!state) {
			throw new Error("No state yet");
		}
		return state.room;
	}
	seat(name: string) {
		return this.room.seats.find((seat) => seat.name === name);
	}
	until(condition: (room: Snapshot) => boolean) {
		return vi.waitFor(() => {
			if (!condition(this.room)) {
				throw new Error(`Still waiting, last state: ${JSON.stringify(this.room)}`);
			}
		});
	}
	untilClosed(code: number) {
		return vi.waitFor(() => expect(this.closed).toBe(code));
	}
	/** Resolves once the server has handled everything sent so far. */
	async settled() {
		const seen = this.messages.length;
		this.send({ t: "sync" });
		await vi.waitFor(() => expect(this.messages.length).toBeGreaterThan(seen));
	}
}

const untilSocketCount = (room: string, count: number) =>
	vi.waitFor(async () => {
		const open = await runInDurableObject(
			roomObject(room),
			(_, ctx) => ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN).length,
		);
		expect(open).toBe(count);
	});

const entryCount = (room: string) =>
	runInDurableObject(roomObject(room), (_, { storage }) => Array.from(storage.kv.list()).length);

const passTime = (ms: number) => {
	vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + ms });
};
afterEach(() => {
	vi.useRealTimers();
});

describe("routing", () => {
	it.each([
		"/api/rooms/%E0%A4%A/ws",
		"/api/rooms/a%20b/ws",
		"/api/rooms/a%2Fb/ws",
		"/api/rooms/abcdefghijklm/ws",
		"/api/other",
	])("answers 404 to %s", async (path) => {
		expect((await request(path, { Upgrade: "websocket" })).status).toBe(404);
	});

	it("asks for an upgrade when the request is plain HTTP", async () => {
		expect((await request(roomPath("plain"), {})).status).toBe(426);
	});

	it("treats composed and decomposed Japanese IDs as the same room", async () => {
		const a = await Client.join("ガイド", "ann");
		await Client.join("ガイド".normalize("NFD"), "bob");
		await a.until(({ seats }) => seats.length === 2);
	});

	it("limits connections from one address", async () => {
		const headers = { Upgrade: "websocket", "CF-Connecting-IP": newAddress() };
		// The limiter may reset once if the minute changes mid-test.
		let allowed = 0;
		let refused: number | undefined;
		while (refused === undefined && allowed <= 240) {
			const response = await request(roomPath("limit"), headers);
			if (response.webSocket) {
				allowed++;
				response.webSocket.accept();
				response.webSocket.close(1000);
			} else {
				refused = response.status;
			}
		}
		expect(refused).toBe(429);
		expect(allowed).toBeGreaterThanOrEqual(120);
	});
});

describe("playing", () => {
	it("hides a vote until everyone has voted", async () => {
		const a = await Client.join("play", "ann");
		const b = await Client.join("play", "bob");
		a.send({ t: "vote", round: 1, card: "5" });
		await b.until(() => b.seat("ann")?.voted === true);
		expect(b.seat("ann")).not.toHaveProperty("card");
		expect(b.texts.join("")).not.toContain('"card"');
		b.send({ t: "vote", round: 1, card: "8" });
		await b.until(({ round }) => round.revealed);
		expect(b.seat("ann")?.card).toBe("5");
	});

	it("reveals without waiting for a spectator, who sees the cards", async () => {
		const a = await Client.join("watch", "ann");
		const b = await Client.join("watch", "bob");
		const c = await Client.join("watch", "cat", undefined, true);
		expect(c.seat("cat")?.spectating).toBe(true);
		a.send({ t: "vote", round: 1, card: "5" });
		b.send({ t: "vote", round: 1, card: "8" });
		await c.until(({ round }) => round.revealed);
		expect(c.seat("ann")?.card).toBe("5");
	});

	it("advances once when two people press next round together", async () => {
		const a = await Client.join("next", "ann");
		const b = await Client.join("next", "bob");
		a.send({ t: "nextRound", round: 1 });
		b.send({ t: "nextRound", round: 1 });
		await Promise.all([a.settled(), b.settled()]);
		expect(a.room.round.number).toBe(2);
	});

	it("tells only the sender that a card is not in the deck", async () => {
		const a = await Client.join("card", "ann");
		const b = await Client.join("card", "bob");
		a.send({ t: "vote", round: 1, card: "XL" });
		await vi.waitFor(() =>
			expect(a.messages.at(-1)).toEqual({ t: "rejected", reason: "invalid_card" }),
		);
		await b.settled();
		expect(b.messages.some(({ t }) => t === "rejected")).toBe(false);
	});

	it("sends a reaction to everyone", async () => {
		const a = await Client.join("react", "ann");
		const b = await Client.join("react", "bob");
		a.send({ t: "react", emoji: "👍" });
		for (const client of [a, b]) {
			await vi.waitFor(() =>
				expect(client.messages.at(-1)).toMatchObject({
					t: "reaction",
					emoji: "👍",
					from: a.room.me,
				}),
			);
		}
	});

	it("ignores commands from someone who has not said hello", async () => {
		const a = await Client.join("mute", "ann");
		const stranger = await Client.open(roomPath("mute"));
		stranger.send({ t: "reveal", round: 1 });
		stranger.send({ t: "react", emoji: "👍" });
		stranger.hello("bob");
		await a.until(({ seats }) => seats.length === 2);
		expect(a.room.round.revealed).toBe(false);
		expect(a.messages.every(({ t }) => t === "state")).toBe(true);
	});

	it("never sends a secret or what is derived from it", async () => {
		const a = await Client.join("secret", "ann");
		const b = await Client.join("secret", "bob");
		await b.settled();
		const hashes = await runInDurableObject(
			roomObject("secret"),
			(_, { storage }) => storage.kv.get<RoomState>("state")?.seats.keys().toArray() ?? [],
		);
		expect(hashes).toHaveLength(2);
		for (const text of [...a.texts, ...b.texts]) {
			expect(text).not.toContain("ann___");
			expect(hashes.some((hash) => text.includes(hash))).toBe(false);
		}
	});
});

describe("staying connected", () => {
	it("keeps connections and votes while hibernating", async () => {
		const a = await Client.join("sleep", "ann");
		const b = await Client.join("sleep", "bob");
		a.send({ t: "vote", round: 1, card: "5" });
		await a.settled();
		await evictDurableObject(roomObject("sleep"));
		b.send({ t: "vote", round: 1, card: "5" });
		await a.until(({ round }) => round.revealed);
		expect(a.seat("bob")).toMatchObject({ card: "5", away: false });
	});

	it("gives back the seat and vote after every connection is cut", async () => {
		const a = await Client.join("cut", "ann");
		await Client.join("cut", "bob");
		a.send({ t: "vote", round: 1, card: "5" });
		await a.settled();
		const { me } = a.room;
		await evictDurableObject(roomObject("cut"), { webSockets: "close" });
		const again = await Client.join("cut", "ann");
		expect(again.room.me).toBe(me);
		expect(again.seat("ann")).toMatchObject({ card: "5", away: false });
		expect(again.seat("bob")).toMatchObject({ away: true });
	});

	it("keeps someone online until their last tab closes", async () => {
		const a = await Client.join("tabs", "ann");
		const first = await Client.join("tabs", "bob");
		const second = await Client.join("tabs", "bob");
		first.ws.close(1000);
		await untilSocketCount("tabs", 2);
		await a.settled();
		expect(a.seat("bob")?.away).toBe(false);
		second.ws.close(1000);
		await a.until(() => a.seat("bob")?.away === true);
	});

	it("shows someone as away when their tab stops answering, until it wakes", async () => {
		const a = await Client.join("frozen", "ann");
		const b = await Client.join("frozen", "bob");
		passTime(151_000);
		await a.settled();
		expect(a.seat("bob")?.away).toBe(true);
		b.send({ t: "sync" });
		await a.until(() => a.seat("bob")?.away === false);
	});

	it("answers ping", async () => {
		const a = await Client.join("ping", "ann");
		a.ws.send("ping");
		await vi.waitFor(() => expect(a.texts).toContain("pong"));
	});

	it("handles what someone sent right before closing", async () => {
		const a = await Client.join("last", "ann");
		const b = await Client.join("last", "bob");
		b.send({ t: "vote", round: 1, card: "5" });
		b.ws.close(1000);
		await a.until(() => a.seat("bob")?.away === true);
		expect(a.seat("bob")?.voted).toBe(true);
	});

	it("closes the connections of someone who leaves", async () => {
		const a = await Client.join("leave", "ann");
		const b = await Client.join("leave", "bob");
		b.send({ t: "leave" });
		await b.untilClosed(1000);
		await a.until(({ seats }) => seats.length === 1);
	});
});

describe("alarms", () => {
	it("reveal the cards once the missing person's grace is over", async () => {
		const a = await Client.join("grace", "ann");
		const b = await Client.join("grace", "bob");
		const c = await Client.join("grace", "cat");
		a.send({ t: "vote", round: 1, card: "5" });
		b.send({ t: "vote", round: 1, card: "5" });
		c.ws.close(1000);
		await a.until(() => a.seat("cat")?.away === true);
		expect(a.room.round.revealed).toBe(false);
		passTime(15_000);
		expect(await runDurableObjectAlarm(roomObject("grace"))).toBe(true);
		await a.until(({ round }) => round.revealed);
	});

	it("delete everything 8 hours after the last person is gone", async () => {
		const a = await Client.join("gone", "ann");
		a.ws.close(1000);
		await untilSocketCount("gone", 0);
		passTime(8 * 60 * MINUTE);
		await runDurableObjectAlarm(roomObject("gone"));
		expect(await entryCount("gone")).toBe(0);
		expect(await runDurableObjectAlarm(roomObject("gone"))).toBe(false);
	});

	it("are set even while everyone is online, so a room cut off by a crash is still deleted", async () => {
		await Client.join("crash", "ann");
		await evictDurableObject(roomObject("crash"), { webSockets: "close" });
		const nextAlarm = () => {
			passTime(8 * 60 * MINUTE + 1);
			return runDurableObjectAlarm(roomObject("crash"));
		};
		expect(await nextAlarm()).toBe(true);
		expect(await nextAlarm()).toBe(true);
		expect(await entryCount("crash")).toBe(0);
	});
});

describe("refusing", () => {
	it.each([
		["an older page", PROTOCOL_VERSION - 1, CLOSE.pageOutdated],
		["a page without a version", "", CLOSE.pageOutdated],
		["a newer page", PROTOCOL_VERSION + 1, CLOSE.serverOutdated],
	])("closes the connection of %s", async (_, version, code) => {
		const client = await Client.open(roomPath("version", version));
		await client.untilClosed(code);
	});

	it.each([
		["nonsense", "nonsense"],
		["an unknown command", JSON.stringify({ t: "unknown" })],
		["an oversized message", JSON.stringify({ t: "sync", padding: "x".repeat(1024) })],
		["binary data", new Uint8Array([1, 2, 3])],
	])("closes the connection on %s", async (_, data) => {
		const a = await Client.join("bad", "ann");
		a.ws.send(data);
		await a.untilClosed(CLOSE.badMessage);
	});

	it("closes the connection of someone sending too much", async () => {
		const a = await Client.join("flood", "ann");
		for (let i = 0; i < 40; i++) {
			a.send({ t: "react", emoji: "👍" });
		}
		await a.untilClosed(CLOSE.tooMany);
	});

	it("turns away the 31st person", async () => {
		await Promise.all(Array.from({ length: 30 }, (_, i) => Client.join("full", `p${i}`)));
		const late = await Client.open(roomPath("full"));
		late.hello("late");
		await late.untilClosed(CLOSE.roomFull);
	});

	it("limits how many rooms one address creates, but not how many it joins", async () => {
		const address = newAddress();
		await Client.join("popular", "host");
		let created = 0;
		let refused: number | undefined;
		// The limiter may reset once if the minute changes mid-test.
		while (refused === undefined && created <= 60) {
			const client = await Client.open(roomPath(`new-${created}`), address);
			client.hello("ann");
			await vi.waitFor(() =>
				expect(client.messages.length + (client.closed ?? 0)).toBeGreaterThan(0),
			);
			refused = client.closed;
			created += refused === undefined ? 1 : 0;
		}
		expect(refused).toBe(CLOSE.tooMany);
		expect(created).toBeGreaterThanOrEqual(30);
		await Client.join("popular", "ann", address);
	});

	it("caps the connections one room holds", async () => {
		const clients = await Promise.all(
			Array.from({ length: 100 }, () => Client.open(roomPath("sockets"))),
		);
		const extra = await Client.open(roomPath("sockets"));
		await extra.untilClosed(CLOSE.roomFull);
		expect(clients.every(({ closed }) => closed === undefined)).toBe(true);
	});

	it("does not let one connection take a second seat", async () => {
		const a = await Client.join("greedy", "ann");
		const b = await Client.join("greedy", "bob");
		b.hello("bob");
		await b.settled();
		b.hello("eve");
		await b.untilClosed(CLOSE.badMessage);
		await a.settled();
		expect(a.room.seats.map(({ name }) => name)).toEqual(["ann", "bob"]);
	});

	it("takes two different hellos sent at once as one person", async () => {
		const a = await Client.join("twice", "ann");
		const b = await Client.open(roomPath("twice"));
		b.hello("bob");
		b.hello("eve");
		await b.untilClosed(CLOSE.badMessage);
		await a.settled();
		expect(a.room.seats).toHaveLength(2);
	});

	it("makes space in a crowded room by closing connections that never said hello", async () => {
		const a = await Client.join("crowd", "ann");
		const idle = await Promise.all(
			Array.from({ length: 99 }, () => Client.open(roomPath("crowd"))),
		);
		passTime(10_000);
		await a.settled();
		await Client.join("crowd", "bob");
		await idle[0]?.untilClosed(CLOSE.idle);
		expect(a.closed).toBeUndefined();
	});

	it("counts connections that never finish closing", async () => {
		// Local clients always finish closing, so stand in for 200 that did not.
		const closing = Array.from({ length: 200 }, () => {
			const { 0: ws } = new WebSocketPair();
			ws.accept();
			ws.close(1000);
			return ws;
		});
		await runInDurableObject(roomObject("stuck"), (_, ctx) => {
			vi.spyOn(ctx, "getWebSockets").mockReturnValueOnce(closing);
		});
		const extra = await Client.open(roomPath("stuck"));
		await extra.untilClosed(CLOSE.roomFull);
	});

	it("does not let one address take every connection of a room", async () => {
		const address = newAddress();
		await Promise.all(Array.from({ length: 60 }, () => Client.open(roomPath("hog"), address)));
		const extra = await Client.open(roomPath("hog"), address);
		await extra.untilClosed(CLOSE.roomFull);
		await Client.join("hog", "ann");
	});

	it("replaces an address's own unused connections before refusing it", async () => {
		const address = newAddress();
		await Promise.all(Array.from({ length: 60 }, () => Client.open(roomPath("stale"), address)));
		passTime(10_000);
		await Client.join("stale", "ann", address);
	});

	it("treats one IPv6 network as one address", async () => {
		await Promise.all(
			Array.from({ length: 60 }, (_, i) =>
				Client.open(roomPath("ipv6"), `2001:db8:1:2::${(i + 1).toString(16)}`),
			),
		);
		const extra = await Client.open(roomPath("ipv6"), "2001:db8:1:2:ffff::1");
		await extra.untilClosed(CLOSE.roomFull);
		await Client.join("ipv6", "ann", "2001:db8:1:3::1");
	});
});
