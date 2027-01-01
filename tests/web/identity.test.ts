import { expect, it } from "vite-plus/test";
import { Identity } from "../../src/web/identity.svelte.ts";

const memoryStorage = (initial: Record<string, string> = {}) => {
	const values = new Map(Object.entries(initial));
	return {
		getItem: (key: string) => values.get(key) ?? null,
		setItem: (key: string, value: string) => void values.set(key, value),
	};
};
const blockedStorage = () => {
	throw new Error("Access denied");
};

it("creates a secret once and keeps it", () => {
	const storage = memoryStorage();
	const { secret } = new Identity(() => storage);
	expect(secret).toMatch(/^[\w-]{22}$/);
	expect(new Identity(() => storage).secret).toBe(secret);
	expect(new Identity(() => memoryStorage()).secret).not.toBe(secret);
});

it("replaces stored values that are not valid", () => {
	const identity = new Identity(() =>
		memoryStorage({ "poker.secret": "x", "poker.name": "  ", "poker.theme": "black" }),
	);
	expect(identity.secret).toMatch(/^[\w-]{22}$/);
	expect(identity.name).toBeNull();
	expect(identity.theme).toBe("pink");
});

it("remembers the name, theme, and role", () => {
	const storage = memoryStorage();
	const identity = new Identity(() => storage);
	expect(identity.rename("  Aki ")).toBe(true);
	expect(identity.rename(" ")).toBe(false);
	identity.theme = "blue";
	identity.spectating = true;
	expect(new Identity(() => storage)).toMatchObject({
		name: "Aki",
		theme: "blue",
		spectating: true,
	});
});

it("works for the life of the page when storage is blocked", () => {
	const identity = new Identity(blockedStorage);
	const { secret } = identity;
	identity.rename("Aki");
	identity.theme = "green";
	expect(identity).toMatchObject({ secret, name: "Aki", theme: "green" });
});
