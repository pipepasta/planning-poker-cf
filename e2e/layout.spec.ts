import type { Page } from "@playwright/test";
import { expect, test } from "@playwright/test";

const WIDTHS = [320, 390, 640, 768, 1024, 1440];

const expectNoSidewaysScroll = async (page: Page) => {
	for (const width of WIDTHS) {
		await page.setViewportSize({ width, height: 800 });
		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - document.documentElement.clientWidth,
		);
		expect(overflow, `at ${width}px`).toBe(0);
		for (const card of await page
			.getByRole("group", { name: "Your hand" })
			.getByRole("button")
			.all()) {
			const box = await card.boundingBox();
			expect(box?.x, `card at ${width}px`).toBeGreaterThanOrEqual(0);
			expect((box?.x ?? 0) + (box?.width ?? 0), `card at ${width}px`).toBeLessThanOrEqual(width);
		}
	}
};

test("no page scrolls sideways, even with the longest names", async ({ page }) => {
	await page.goto("/");
	await expect(page.getByRole("heading", { name: "Join a table" })).toBeVisible();
	await expectNoSidewaysScroll(page);

	await page.goto(`/rooms/WWWW-${Math.random().toString(36).slice(2, 8)}W`);
	await page.getByLabel("Your name").fill("W".repeat(24));
	await expectNoSidewaysScroll(page);
	await page.getByRole("button", { name: "Join", exact: true }).click();
	await expect(page.getByRole("listitem")).toHaveCount(1);
	await expectNoSidewaysScroll(page);

	await page.getByRole("button", { name: "Settings" }).click();
	await page.getByText("Spectator", { exact: true }).click();
	await page.getByRole("button", { name: "Close" }).click();
	await expect(page.getByRole("list", { name: "Spectators" })).toBeVisible();
	await expectNoSidewaysScroll(page);
});

test("revealing the result does not move the page", async ({ page }) => {
	// Tall enough that clicking never scrolls, which would look like movement.
	await page.setViewportSize({ width: 1280, height: 1000 });
	await page.goto(`/rooms/e2e-${Math.random().toString(36).slice(2, 8)}`);
	await page.getByLabel("Your name").fill("Ann");
	await page.getByRole("button", { name: "Join", exact: true }).click();
	const list = page.getByRole("list", { name: "Participants" });
	const before = await list.boundingBox();
	await page.getByRole("button", { name: "5", exact: true }).click();
	await page.getByRole("button", { name: "Reveal cards" }).click();
	await expect(page.getByRole("region", { name: "Result" })).toContainText("5");
	expect(await list.boundingBox()).toEqual(before);
});

test("settings opened from the dark header are readable", async ({ page }) => {
	await page.goto("/");
	await page.getByRole("button", { name: "Settings" }).click();
	const colorOf = (selector: string) =>
		page
			.locator(selector)
			.first()
			.evaluate((element) => getComputedStyle(element).color);
	expect(await colorOf("dialog h2")).toBe(await colorOf("main h1"));
});
