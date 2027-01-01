import { expect, it } from "vite-plus/test";
import { networkOf } from "../../src/worker/address.ts";

it.each([
	["203.0.113.7", "203.0.113.7"],
	["2001:db8:1:2:3:4:5:6", "2001:db8:1:2"],
	["2001:db8:1:2::", "2001:db8:1:2"],
	["2001:DB8:0001:2::9", "2001:db8:1:2"],
	["2001:db8::1", "2001:db8:0:0"],
	["::1", "0:0:0:0"],
	["::ffff:203.0.113.7", "203.0.113.7"],
])("groups %s as %s", (address, network) => {
	expect(networkOf(address)).toBe(network);
});
