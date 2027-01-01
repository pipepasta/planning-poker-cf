import { is } from "valibot";
import { parseName, Secret } from "../shared/protocol.ts";

export const THEMES = ["pink", "blue", "green", "purple", "orange"] as const;
export type Theme = (typeof THEMES)[number];

type KeyValue = Pick<Storage, "getItem" | "setItem">;

const KEYS = { secret: "poker.secret", name: "poker.name", theme: "poker.theme" } as const;

const createSecret = (): string =>
	btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
		.replaceAll("+", "-")
		.replaceAll("/", "_")
		.replaceAll("=", "");

export class Identity {
	readonly secret: string;
	#name: string | null = $state(null);
	#theme: Theme = $state("pink");
	readonly #storage: () => KeyValue | null;

	/** Takes a function because browsers that block storage throw when it is first touched. */
	constructor(storage: () => KeyValue | null) {
		this.#storage = storage;
		const secret = this.#read(KEYS.secret);
		if (is(Secret, secret)) {
			this.secret = secret;
		} else {
			this.secret = createSecret();
			this.#write(KEYS.secret, this.secret);
		}
		this.#name = parseName(this.#read(KEYS.name) ?? "");
		const theme = this.#read(KEYS.theme);
		this.#theme = THEMES.find((id) => id === theme) ?? "pink";
	}

	get name(): string | null {
		return this.#name;
	}

	rename(raw: string): boolean {
		const name = parseName(raw);
		if (name === null) {
			return false;
		}
		this.#name = name;
		this.#write(KEYS.name, name);
		return true;
	}

	get theme(): Theme {
		return this.#theme;
	}

	set theme(theme: Theme) {
		this.#theme = theme;
		this.#write(KEYS.theme, theme);
	}

	#read(key: string): string | null {
		try {
			return this.#storage()?.getItem(key) ?? null;
		} catch {
			return null;
		}
	}

	#write(key: string, value: string): void {
		try {
			this.#storage()?.setItem(key, value);
		} catch {
			// The value still lives in memory until the page closes.
		}
	}
}
