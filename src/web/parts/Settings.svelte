<script lang="ts">
	import SettingsIcon from "@lucide/svelte/icons/settings";
	import { DECK_IDS, DECKS } from "../../shared/deck.ts";
	import { METRIC_IDS, metricsFor } from "../../shared/results.ts";
	import type { Identity } from "../identity.svelte.ts";
	import { METRIC_LABELS } from "../labels.ts";
	import type { RoomStore } from "../room.svelte.ts";
	import Dialog from "./Dialog.svelte";
	import NameForm from "./NameForm.svelte";
	import RolePicker from "./RolePicker.svelte";
	import Segmented from "./Segmented.svelte";
	import ThemePicker from "./ThemePicker.svelte";

	let { identity, store }: { identity: Identity; store?: RoomStore } = $props();

	let open = $state(false);
	const room = $derived(store?.status.state === "open" ? store.room : null);
	const voteCount = $derived(room?.seats.filter(({ voted }) => voted).length ?? 0);

	const saveName = (name: string) => {
		if (store) {
			store.rename(name);
		} else {
			identity.rename(name);
		}
		open = false;
	};
</script>

<button class="btn-icon" aria-label="Settings" onclick={() => (open = true)}>
	<SettingsIcon size={18} />
</button>

<Dialog title="Settings" bind:open>
	<div class="flex flex-col gap-6">
		{#if store && room}
			<section class="flex flex-col gap-4">
				<div>
					<h3 class="font-semibold">Room</h3>
					<p class="text-sm text-muted-foreground">These change the room for everyone in it.</p>
				</div>
				<div>
					<Segmented
						label="Deck"
						options={DECK_IDS.map((value) => ({ value, label: DECKS[value].label }))}
						value={room.deck}
						onchange={(deck) => store.setDeck(deck)}
					/>
					{#if voteCount > 0}
						<p class="mt-2 text-sm text-muted-foreground">
							Changing the deck clears {voteCount}
							{voteCount === 1 ? "vote" : "votes"}.
						</p>
					{/if}
				</div>
				<Segmented
					label="Result shown"
					options={METRIC_IDS.map((value) => ({
						value,
						label: METRIC_LABELS[value],
						disabled: !metricsFor(room.deck).includes(value),
					}))}
					value={room.metric}
					onchange={(metric) => store.setMetric(metric)}
				/>
			</section>
		{/if}
		<section class="flex flex-col gap-4">
			{#if store}<h3 class="font-semibold">You</h3>{/if}
			<NameForm name={identity.name} action="Save" onsave={saveName} />
			{#if !store}
				<RolePicker
					spectating={identity.spectating}
					onchange={(spectating) => (identity.spectating = spectating)}
				/>
			{:else if room}
				<RolePicker
					spectating={store.spectating}
					onchange={(spectating) => store.setSpectating(spectating)}
				/>
			{/if}
			<div>
				<p class="caption mb-2" aria-hidden="true">Theme color</p>
				<ThemePicker {identity} />
			</div>
		</section>
	</div>
</Dialog>
