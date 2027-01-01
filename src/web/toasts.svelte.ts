const SHOWN_MS = 3000;

interface Toast {
	readonly id: number;
	readonly message: string;
}

class Toasts {
	list: ReadonlyArray<Toast> = $state.raw([]);
	#nextId = 1;

	show(message: string): void {
		const id = this.#nextId++;
		this.list = [...this.list, { id, message }];
		setTimeout(() => this.dismiss(id), SHOWN_MS);
	}

	dismiss(id: number): void {
		this.list = this.list.filter((toast) => toast.id !== id);
	}
}

export const toasts = new Toasts();
