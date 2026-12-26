import { execFileSync } from "node:child_process";
import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { run } from "./commands.ts";
import type { Step, Tools } from "./commands.ts";

// npm run safety, with the project's own cf. It needs CLOUDFLARE_ACCOUNT_ID, as in docs/runbook.md.

const terminal = createInterface({ input: stdin, output: stdout });

/** The values travel beside the SQL, never inside it, and no shell reads any of it. */
const query = async (database: string, steps: Array<Step>) => {
	const answer: unknown = JSON.parse(
		execFileSync("npx", ["cf", "d1", "query", database, "--batch", JSON.stringify(steps)], {
			cwd: import.meta.dirname,
			encoding: "utf8",
			// What is held of one report can be long.
			maxBuffer: 256 * 1024 * 1024,
			stdio: ["ignore", "pipe", "inherit"],
		}),
	);
	if (!isAnswer(answer) || answer.length !== steps.length) {
		throw new Error("Cloudflare’s answer can’t be read. Look before you try again.");
	}
	return answer.map(({ results }) => results);
};

type Rows = Awaited<ReturnType<Tools["query"]>>;
const isAnswer = (answer: unknown): answer is Array<{ results: Rows[number] }> =>
	Array.isArray(answer) &&
	answer.every(
		(one: unknown) =>
			typeof one === "object" && one !== null && "results" in one && Array.isArray(one.results),
	);

try {
	const isDone = await run(process.argv.slice(2), {
		query,
		ask: (question) => terminal.question(question),
		print: (line) => stdout.write(`${line}\n`),
	});
	process.exitCode = isDone ? 0 : 1;
} finally {
	terminal.close();
}
