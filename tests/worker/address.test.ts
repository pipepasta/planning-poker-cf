import { array, assert, boolean, integer, nat, property, tuple } from "fast-check";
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

const group = integer({ min: 0, max: 0xff_ff });
const fourGroups = tuple(group, group, group, group);
const plain = (groups: ReadonlyArray<number>) => groups.map((n) => n.toString(16)).join(":");

it("gives every spelling of an address the same network", async () => {
	await assert(
		property(
			fourGroups,
			fourGroups,
			boolean(),
			boolean(),
			(network, host, isPadded, isUpperCase) => {
				const spelled = [...network, ...host]
					.map((n) => n.toString(16).padStart(isPadded ? 4 : 1, "0"))
					.join(":");
				expect(networkOf(isUpperCase ? spelled.toUpperCase() : spelled)).toBe(plain(network));
			},
		),
	);
});

it("reads a shortened address like its full form", async () => {
	const groups = array(group, { minLength: 1, maxLength: 7 });
	await assert(
		property(groups, nat(7), (written, position) => {
			const split = Math.min(position, written.length);
			const head = written.slice(0, split);
			const tail = written.slice(split);
			const zeros = Array.from({ length: 8 - written.length }, () => 0);
			expect(networkOf(`${plain(head)}::${plain(tail)}`)).toBe(
				networkOf(plain([...head, ...zeros, ...tail])),
			);
		}),
	);
});
