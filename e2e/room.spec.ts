import type { Browser, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

const newRoom = () => `/rooms/e2e-${Math.random().toString(36).slice(2, 8)}`;
const people = (page: Page) =>
	page.getByRole("list", { name: "Participants" }).getByRole("listitem");
const person = (page: Page, name: string) => people(page).filter({ hasText: name });
const card = (page: Page, name: string) =>
	page.getByRole("group", { name: "Your hand" }).getByRole("button", { name, exact: true });
const result = (page: Page) => page.getByRole("region", { name: "Result" });
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });

const enter = async (page: Page, room: string, name: string) => {
	await page.goto(room);
	await page.getByLabel("Your name").fill(name);
	await button(page, "Join").click();
	await expect(person(page, name)).toBeVisible();
};

const join = async (browser: Browser, room: string, name: string) => {
	const context = await browser.newContext();
	const page = await context.newPage();
	await enter(page, room, name);
	return page;
};

test("two people vote, see the result and start the next round", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	await expect(people(ann)).toHaveCount(2);

	await card(ann, "5").click();
	await expect(card(ann, "5")).toHaveAttribute("aria-pressed", "true");
	await expect(person(bob, "Ann")).toContainText("Ann, voted");
	await card(bob, "8").click();
	await expect(result(ann)).toContainText("8");
	await expect(person(bob, "Ann")).toContainText("Ann, 5");
	await expect(result(ann)).not.toContainText("Consensus!");

	await card(bob, "5").click();
	await expect(result(ann)).toContainText("Consensus!");

	await button(ann, "Next round").click();
	await expect(person(bob, "Ann")).toContainText("Ann, choosing");
	await expect(card(ann, "5")).toHaveAttribute("aria-pressed", "false");
});

test("people join as voters, and can switch to spectating and back", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	const cat = await join(browser, room, "Cat");
	await expect(people(ann)).toHaveCount(3);
	const spectators = ann.getByRole("list", { name: "Spectators" });
	await button(cat, "Settings").click();
	await cat.getByRole("dialog").getByText("Spectator", { exact: true }).click();
	await button(cat, "Close").click();
	await expect(spectators).toContainText("Cat");
	await expect(people(ann)).toHaveCount(2);
	await expect(card(cat, "5")).toHaveCount(0);

	await card(ann, "5").click();
	await expect(ann.getByText("1 / 2 voted")).toBeVisible();
	await card(bob, "8").click();
	await expect(result(cat)).toContainText("8");

	await cat.reload();
	await expect(spectators).toContainText("Cat");
	await button(cat, "Start voting").click();
	await expect(people(ann)).toHaveCount(3);
	await expect(spectators).toBeHidden();
	await card(cat, "5").click();
	await expect(person(ann, "Cat")).toContainText("Cat, 5");
});

test("the lowest and highest votes are marked while they differ", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	const cat = await join(browser, room, "Cat");
	await card(ann, "13").click();
	await card(bob, "5").click();
	await expect(person(cat, "Bob")).toContainText("Bob, voted");
	await expect(people(cat).filter({ hasText: /lowest|highest/ })).toHaveCount(0);
	await card(cat, "8").click();
	await expect(person(cat, "Ann")).toContainText("Ann, 13, highest");
	await expect(person(cat, "Bob")).toContainText("Bob, 5, lowest");
	await expect(people(cat).filter({ hasText: /lowest|highest/ })).toHaveCount(2);

	await card(ann, "8").click();
	await expect(person(cat, "Ann")).toContainText("Ann, 8, highest");
	await card(bob, "8").click();
	await expect(result(cat)).toContainText("Consensus!");
	await expect(people(cat).filter({ hasText: /lowest|highest/ })).toHaveCount(0);
});

const flipDelays = (page: Page) =>
	page.evaluate(() =>
		document
			.getAnimations()
			.filter(({ effect }) => effect?.getTiming().duration === 500)
			.map(({ effect }) => effect?.getTiming().delay),
	);

test("cards turn one after another, but at once for people who join later", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	await card(ann, "5").click();
	await card(bob, "8").click();
	await expect.poll(() => flipDelays(ann), { intervals: [20] }).toEqual([0, 70]);
	await expect(result(ann)).toContainText("8");
	const late = await join(browser, room, "Cat");
	expect(await flipDelays(late)).toEqual([]);
});

test("consensus is celebrated, but not for people who join later", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	await card(ann, "5").click();
	await card(bob, "5").click();
	await expect(result(ann)).toContainText("Consensus!");
	await expect(ann.locator("canvas")).toBeAttached();
	const late = await join(browser, room, "Cat");
	await expect(result(late)).toContainText("Consensus!");
	await late.waitForTimeout(500);
	await expect(late.locator("canvas")).not.toBeAttached();
});

test("nothing flies or falls for people who prefer less motion", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	await ann.emulateMedia({ reducedMotion: "reduce" });
	await card(ann, "5").click();
	await card(bob, "5").click();
	await expect(result(ann)).toContainText("Consensus!");
	await expect(bob.locator("canvas")).toBeAttached();
	await expect(ann.locator("canvas")).not.toBeAttached();
	const moving = await ann.evaluate(
		() => document.getAnimations().filter(({ playState }) => playState === "running").length,
	);
	expect(moving).toBe(0);
});

test("pressing the chosen card again takes back the vote until the reveal", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	await card(ann, "5").dblclick();
	await expect(person(bob, "Ann")).toContainText("Ann, voted");
	await expect(card(ann, "5")).toHaveAttribute("aria-pressed", "true");

	await card(ann, "5").press("Enter");
	await expect(person(bob, "Ann")).toContainText("Ann, choosing");
	await expect(card(ann, "5")).toHaveAttribute("aria-pressed", "false");
	await card(bob, "8").click();
	await expect(person(ann, "Bob")).toContainText("Bob, voted");

	await card(ann, "3").click();
	await expect(person(bob, "Ann")).toContainText("Ann, 3");
	await card(ann, "3").press("Enter");
	await button(ann, "React 👍").click();
	await expect(bob.getByText("👍").first()).toBeVisible();
	await expect(person(bob, "Ann")).toContainText("Ann, 3");
});

test("one person can reveal before everyone has voted", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	await expect(button(ann, "Reveal cards")).toBeDisabled();
	await card(ann, "Skip").click();
	await button(bob, "Reveal cards").click();
	await expect(person(bob, "Ann")).toContainText("Ann, Skip");
	await expect(person(ann, "Bob")).toContainText("Bob, no vote");
	await expect(button(ann, "Reveal cards")).toBeDisabled();
});

test("from the home page to a shared table", async ({ page }) => {
	await page.goto("/");
	await button(page, "Deal a new table").click();
	await expect(page).toHaveURL(/\/rooms\/[a-z2-9]{8}$/);
	await page.getByLabel("Your name").fill("Ann");
	await button(page, "Join").click();
	await expect(button(page, "Invite people")).toBeVisible();
	await page.getByRole("link", { name: "macaroni poker, home" }).click();
	await expect(page.getByRole("heading", { name: "Join a table" })).toBeVisible();
	await page.getByLabel("Room ID").fill("a b");
	await expect(button(page, "Join")).toBeDisabled();
	await page.getByLabel("Room ID").fill(`会議室${Math.random().toString(36).slice(2, 8)}`);
	await button(page, "Join").click();
	await expect(person(page, "Ann")).toBeVisible();
});

test("going home gives up the seat", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	await expect(people(ann)).toHaveCount(2);
	await bob.getByRole("link", { name: "macaroni poker, home" }).click();
	await expect(people(ann)).toHaveCount(1);
});

test("settings change the room for everyone, and the name for the person", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	await card(ann, "5").click();
	await expect(person(bob, "Ann")).toContainText("Ann, voted");

	await button(ann, "Settings").click();
	const settings = ann.getByRole("dialog", { name: "Settings" });
	await expect(settings).toContainText("Changing the deck clears 1 vote.");
	await settings.getByText("Mode", { exact: true }).click();
	await expect(result(bob)).toContainText("Mode");
	await settings.getByText("T-shirt", { exact: true }).click();
	await expect(card(bob, "XL")).toBeVisible();
	await expect(settings.getByRole("radio", { name: "Average" })).toBeDisabled();
	await settings.getByLabel("blue").check({ force: true });
	await expect(ann.locator("html")).toHaveAttribute("data-theme", "blue");
	await settings.getByLabel("Your name").fill("Anna");
	await button(ann, "Save").click();
	await expect(settings).toBeHidden();
	await expect(person(bob, "Anna")).toBeVisible();

	await ann.reload();
	await expect(ann.locator("html")).toHaveAttribute("data-theme", "blue");
	await expect(person(ann, "Anna")).toBeVisible();
});

test("the timer pauses for everyone", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	await expect(ann.getByRole("timer")).toHaveText("00:02");
	await button(ann, "Pause timer").click();
	await expect(button(bob, "Resume timer")).toBeVisible();
	const stopped = await ann.getByRole("timer").textContent();
	await expect(bob.getByRole("timer")).toHaveText(stopped ?? "");
	await button(bob, "Reset timer").click();
	await expect(ann.getByRole("timer")).toHaveText("00:00");
});

test("reactions reach everyone, including ones from the full picker", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	const table = bob.locator("section", { has: bob.getByRole("list", { name: "Participants" }) });
	await button(ann, "React 👍").click();
	await expect(table).toContainText("👍");
	const outside: Array<string> = [];
	ann.on("request", (request) => {
		if (new URL(request.url()).origin !== new URL(ann.url()).origin) {
			outside.push(request.url());
		}
	});
	await button(ann, "More emoji").click();
	await ann.getByRole("combobox").fill("pizza");
	await ann.getByRole("option", { name: /pizza/ }).click();
	await expect(table).toContainText("🍕");
	expect(outside).toEqual([]);
});

test("the hand works from the keyboard", async ({ page }) => {
	await enter(page, newRoom(), "Ann");
	await card(page, "0.5").focus();
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("ArrowRight");
	await page.keyboard.press("Enter");
	await expect(card(page, "2")).toHaveAttribute("aria-pressed", "true");
	await page.keyboard.press("ArrowLeft");
	await expect(card(page, "1")).toBeFocused();
});

test("a reload gives back the same seat and vote", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	await card(ann, "13").click();
	await expect(person(bob, "Ann")).toContainText("Ann, voted");
	await ann.reload();
	await expect(card(ann, "13")).toHaveAttribute("aria-pressed", "true");
	await expect(people(ann)).toHaveCount(2);
});

test("others see when someone closes the page", async ({ browser }) => {
	const room = newRoom();
	const ann = await join(browser, room, "Ann");
	const bob = await join(browser, room, "Bob");
	await bob.close();
	await expect(person(ann, "Bob")).toContainText("away");
});

test("a cut connection comes back by itself, with the vote kept", async ({ page }) => {
	let cut: (() => Promise<void>) | undefined;
	await page.routeWebSocket(/\/api\/rooms\//, (socket) => {
		const server = socket.connectToServer();
		cut = async () => {
			await server.close();
			await socket.close({ code: 4999 });
		};
	});
	await enter(page, newRoom(), "Ann");
	await card(page, "5").click();
	await expect(person(page, "Ann")).toContainText("voted");
	await cut?.();
	await expect(page.getByRole("status")).toContainText("Reconnecting…");
	await expect(card(page, "5")).toBeDisabled();
	await expect(page.getByRole("status")).toBeEmpty();
	await expect(card(page, "5")).toHaveAttribute("aria-pressed", "true");
});

test.describe("when the room cannot be used", () => {
	test("an outdated page reloads once, then asks the person", async ({ page }) => {
		let loads = 0;
		await page.routeWebSocket(/\/api\/rooms\//, (socket) => socket.close({ code: 4000 }));
		await page.goto(newRoom());
		page.on("domcontentloaded", () => loads++);
		await page.getByLabel("Your name").fill("Ann");
		await button(page, "Join").click();
		await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
		await expect.poll(() => loads).toBe(1);
	});

	test("a full room says so", async ({ page }) => {
		await page.routeWebSocket(/\/api\/rooms\//, (socket) => socket.close({ code: 4003 }));
		await page.goto(newRoom());
		await page.getByLabel("Your name").fill("Ann");
		await button(page, "Join").click();
		await expect(page.getByRole("heading", { name: "This table is full" })).toBeVisible();
	});

	test("a link that cannot be a room says so", async ({ page }) => {
		await page.goto("/rooms/much-too-long-to-be-a-room");
		await expect(page.getByRole("heading", { name: "No table here" })).toBeVisible();
	});
});

test("a room link answers clients that are not browsers, such as link previews", async ({
	request,
}) => {
	const response = await request.get(newRoom());
	expect(response.status()).toBe(200);
	expect(response.headers()["content-type"]).toContain("text/html");
});
