export type Task<T = void> = () => Promise<T>;
export type Parallel<T = void> = Task<T>[];

/** Run tasks strictly one after another and collect their results. */
export const runSequential = async <T>(tasks: Task<T>[]): Promise<T[]> => {
	const results: T[] = [];
	for (const task of tasks) {
		results.push(await task());
	}
	return results;
};

/**
 * Run a plan where single tasks execute sequentially and arrays execute in parallel at that point in the flow.
 *
 * Example:
 * runPlan([taskA, [taskB1, taskB2], taskC]);
 * - taskA runs first
 * - taskB1/B2 run simultaneously after taskA completes
 * - taskC waits for B1/B2
 */
export const runPlan = async <T>(plan: Array<Task<T> | Parallel<T>>): Promise<T[]> => {
	const results: T[] = [];
	for (const step of plan) {
		if (Array.isArray(step)) {
			results.push(...(await Promise.all(step.map(task => task()))));
		} else {
			results.push(await step());
		}
	}
	return results;
};
