import type { Command, ServerMessage } from "../shared/protocol.ts";
import { CLOSE, PING, PONG } from "../shared/protocol.ts";

const ANSWER_MS = 10_000;
const WAKE_ANSWER_MS = 5000;
const PING_MS = 30_000;
const FIRST_RETRY_MS = 500;
const LAST_RETRY_MS = 15_000;
const TOO_MANY_RETRY_MS = 30_000;

export type Status =
	| { readonly state: "connecting" | "open" | "waiting" }
	| { readonly state: "stopped"; readonly reason: StopReason };
export type StopReason = "outdated" | "error" | "full" | "left";

const STOP_REASONS: ReadonlyMap<number, StopReason> = new Map([
	[CLOSE.pageOutdated, "outdated"],
	[CLOSE.badMessage, "error"],
	[CLOSE.roomFull, "full"],
]);

export type Socket = Pick<WebSocket, "send" | "close">;

export interface SocketEvents {
	readonly opened: () => void;
	readonly received: (data: string) => void;
	readonly closed: (code: number) => void;
}

export type OpenSocket = (events: SocketEvents) => Socket;

interface Options {
	readonly openSocket: OpenSocket;
	readonly hello: () => Command;
	readonly onMessage: (message: ServerMessage) => void;
	readonly onStatus: (status: Status) => void;
	readonly random?: () => number;
}

// The server is ours and the version is checked on connecting, so its messages are trusted.
const parseMessage: (data: string) => ServerMessage = JSON.parse;

type Timer = ReturnType<typeof setTimeout>;

export class Connection {
	#status: Status = { state: "waiting" };
	#socket: Socket | null = null;
	#failures = 0;
	#retry: Timer | undefined;
	#ping: Timer | undefined;
	#deadline: Timer | undefined;
	readonly #options: Options;

	constructor(options: Options) {
		this.#options = options;
	}

	start(): void {
		this.#connect();
	}

	stop(): void {
		this.#end({ state: "stopped", reason: "left" });
	}

	/** Returns false when not connected. Nothing is queued, since a late vote would surprise people. */
	send(command: Command): boolean {
		if (this.#status.state !== "open") {
			return false;
		}
		this.#socket?.send(JSON.stringify(command));
		return true;
	}

	/** Call when the page becomes visible, the network returns, or the person asks to retry. */
	wake(): void {
		if (this.#status.state === "waiting") {
			this.#connect();
		} else if (this.send({ t: "sync" })) {
			this.#expectAnswer(WAKE_ANSWER_MS);
		}
	}

	#connect(): void {
		clearTimeout(this.#retry);
		// A dead connection may take minutes to report its close, so ignore all but the current one.
		const ifCurrent =
			<T extends Array<unknown>>(handle: (...args: T) => void) =>
			(...args: T) => {
				if (this.#socket === socket) {
					handle(...args);
				}
			};
		const socket: Socket = this.#options.openSocket({
			opened: ifCurrent(() => socket.send(JSON.stringify(this.#options.hello()))),
			received: ifCurrent((data: string) => this.#receive(data)),
			closed: ifCurrent((code: number) => this.#closed(code)),
		});
		this.#socket = socket;
		this.#setStatus({ state: "connecting" });
		this.#expectAnswer(ANSWER_MS);
	}

	#receive(data: string): void {
		this.#answered();
		if (data === PONG) {
			return;
		}
		const message = parseMessage(data);
		if (message.t === "state" && this.#status.state === "connecting") {
			this.#failures = 0;
			this.#schedulePing();
			this.#setStatus({ state: "open" });
		}
		this.#options.onMessage(message);
	}

	#closed(code: number): void {
		const reason = STOP_REASONS.get(code);
		if (reason) {
			this.#end({ state: "stopped", reason });
			return;
		}
		const ceiling = Math.min(LAST_RETRY_MS, FIRST_RETRY_MS * 2 ** this.#failures);
		const delay =
			code === CLOSE.tooMany
				? TOO_MANY_RETRY_MS
				: ceiling * (this.#options.random ?? Math.random)();
		this.#failures++;
		this.#end({ state: "waiting" });
		this.#retry = setTimeout(() => this.#connect(), delay);
	}

	#end(status: Status): void {
		clearTimeout(this.#retry);
		clearTimeout(this.#ping);
		this.#answered();
		const socket = this.#socket;
		this.#socket = null;
		socket?.close();
		this.#setStatus(status);
	}

	#schedulePing(): void {
		clearTimeout(this.#ping);
		this.#ping = setTimeout(() => {
			this.#socket?.send(PING);
			this.#expectAnswer(ANSWER_MS);
			this.#schedulePing();
		}, PING_MS);
	}

	#expectAnswer(ms: number): void {
		this.#answered();
		this.#deadline = setTimeout(() => this.#closed(1006), ms);
	}

	#answered(): void {
		clearTimeout(this.#deadline);
	}

	#setStatus(status: Status): void {
		this.#status = status;
		this.#options.onStatus(status);
	}
}
