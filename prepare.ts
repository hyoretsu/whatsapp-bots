import { $ } from "bun";

const sequentially = async <T>(tasks: Promise<T>[]): Promise<T[]> => {
	const results: T[] = [];

	for (const task of tasks) {
		results.push(await task);
	}

	return results;
};

const prepare = async () => {
	try {
		await Promise.all([
			sequentially([
				$`git config --local core.hooksPath .githooks`.quiet(),
				$`git config --local core.autocrlf false`.quiet(),
				$`git config --local core.ignorecase false`.quiet(),
				$`git config --local core.longpaths true`.quiet(),
				$`git config --local push.autoSetupRemote true`.quiet(),
			]),
		]);
	} catch {}
};

prepare();
