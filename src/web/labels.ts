import type { Card } from "../shared/deck.ts";
import { SKIP } from "../shared/deck.ts";
import type { MetricId } from "../shared/results.ts";

export const METRIC_LABELS: Record<MetricId, string> = {
	average: "Average",
	mode: "Mode",
	scrum: "Scrum",
};

export const cardLabel = (card: Card): string => (card === SKIP ? "?" : card);
export const cardName = (card: Card): string => (card === SKIP ? "Skip" : card);
