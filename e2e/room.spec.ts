import type { Browser, Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

const newRoom = () => `/rooms/e2e-${Math.random().toString(36).slice(2, 8)}`;
const people = (page: Page) =>
	page.getByRole("list", { name: "Participants" }).getByRole("listitem");
const card = (page: Page, name: string) =>
	page.getByRole("group", { name: "Your hand" }).getByRole("button", { name, exact: true });

const join = async (browser: Browser, room: string) => {
	const context = await browser.newContext();
	const page = await context.newPage();
	await page.goto(room);
	await expect(page.getByRole("status")).toHaveText("Connected");
	return { context, page };
};

test("two people vote, see the result and start the next round", async ({ browser }) => {
	const room = newRoom();
	const a = await join(browser, room);
	const b = await join(browser, room);
	await expect(people(a.page)).toHaveCount(2);

	await card(a.page, "5").click();
	await expect(card(a.page, "5")).toHaveAttribute("aria-pressed", "true");
	await expect(people(b.page).first()).toHaveText(/voted/);
	await card(b.page, "8").click();
	await expect(a.page.getByTestId("result")).toHaveText("8");
	await expect(people(b.page).first()).toHaveText(/5/);

	await a.page.getByRole("button", { name: "Next round" }).click();
	await expect(b.page.getByText("Round 2")).toBeVisible();
	await expect(card(a.page, "5")).toHaveAttribute("aria-pressed", "false");
});

test("a reload gives back the same seat and vote", async ({ browser }) => {
	const room = newRoom();
	const a = await join(browser, room);
	const b = await join(browser, room);
	await card(a.page, "13").click();
	await expect(people(b.page).first()).toHaveText(/voted/);
	await a.page.reload();
	await expect(card(a.page, "13")).toHaveAttribute("aria-pressed", "true");
	await expect(people(a.page)).toHaveCount(2);
});

test("others see when someone closes the page", async ({ browser }) => {
	const room = newRoom();
	const a = await join(browser, room);
	const b = await join(browser, room);
	await b.page.close();
	await expect(people(a.page).nth(1)).toHaveText(/away/);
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
	await page.goto(newRoom());
	await card(page, "5").click();
	await expect(people(page)).toHaveText(/5/);
	await cut?.();
	await expect(page.getByRole("status")).toHaveText("Reconnecting…");
	await expect(card(page, "5")).toBeDisabled();
	await expect(page.getByRole("status")).toHaveText("Connected");
	await expect(card(page, "5")).toHaveAttribute("aria-pressed", "true");
});

test("an outdated page reloads once, then asks the person", async ({ page }) => {
	let loads = 0;
	page.on("domcontentloaded", () => loads++);
	await page.routeWebSocket(/\/api\/rooms\//, (socket) => socket.close({ code: 4000 }));
	await page.goto(newRoom());
	await expect(page.getByRole("alert")).toHaveText("Something went wrong. Reload the page.");
	await expect.poll(() => loads).toBe(2);
});

test("a room link answers clients that are not browsers, such as link previews", async ({
	request,
}) => {
	const response = await request.get(newRoom());
	expect(response.status()).toBe(200);
	expect(response.headers()["content-type"]).toContain("text/html");
});
