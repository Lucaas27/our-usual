// Prints what run.sh measured as a table: the middle one of each step's times.
import { readFileSync } from "node:fs";

const parts = [];
for (const line of readFileSync(process.argv[2], "utf8").trim().split("\n")) {
  const { part, name, load, ...found } = JSON.parse(line);
  if (part) parts.push({ part, load, steps: new Map() });
  else if (name !== "done") {
    const { steps } = parts.at(-1);
    steps.set(name, [...(steps.get(name) ?? []), found]);
  }
}
const middle = (runs, field) => {
  const all = runs.map((run) => run[field]).filter((value) => value !== undefined);
  return all.sort((a, b) => a - b)[Math.floor(all.length / 2)] ?? "";
};
for (const { part, load, steps } of parts) {
  console.log(`\n${part} (how busy the Mac was: ${load})\n`);
  const fields = ["settled", "longest", "still", "undrawn", "requests", "memory", "photos"];
  console.log(`| Step | ${fields.join(" | ")} |\n|---|${fields.map(() => "---:|").join("")}`);
  for (const [name, runs] of steps) {
    if (name === "failed") console.log(`FAILED: ${runs[0].error}`);
    else console.log(`| ${name} | ${fields.map((field) => middle(runs, field)).join(" | ")} |`);
  }
}
