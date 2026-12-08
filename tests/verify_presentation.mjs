import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const root = new URL("../", import.meta.url);
const markup = readFileSync(new URL("routing-20261207.html", root), "utf8");
const script = readFileSync(new URL("exhibit.js", root), "utf8");
const recordsTable = markup.match(/<table[^>]*id="records"[^>]*>([\s\S]*?)<\/table>/)[1];
const allocators = [...recordsTable.matchAll(/data-allocator="(Default|Dynamic)"/g)].map(match => match[1]);
assert.equal(allocators.length, 120);

function load(href) {
  const listeners = {};
  const filter = { value: "all", addEventListener: (event, callback) => { listeners[event] = callback; } };
  const count = { textContent: "" };
  const disclosure = { open: false };
  const rows = allocators.map(allocator => ({ dataset: { allocator }, hidden: false }));
  const window = {
    location: { href },
    history: {
      state: { reviewerContext: "preserved" },
      replaceState(state, title, destination) {
        assert.equal(state.reviewerContext, "preserved");
        assert.equal(title, "");
        window.location.href = destination;
      }
    },
    addEventListener(event, callback) { listeners[event] = callback; }
  };
  const document = {
    getElementById(id) {
      const controls = { "allocator-filter": filter, "row-count": count, "numeric-records": disclosure };
      assert.ok(id in controls);
      return controls[id];
    },
    querySelectorAll(selector) { assert.equal(selector, "#records tbody tr"); return rows; }
  };
  runInNewContext(script, { document, window, URL });
  return { rows, filter, count, disclosure, window, listeners };
}

const page = load("https://example.test/exhibit/?review=1#evidence");
assert.equal(page.count.textContent, "120 of 120 rows shown");
for (const allocator of ["Default", "Dynamic"]) {
  page.filter.value = allocator;
  page.listeners.change();
  assert.equal(page.rows.filter(row => !row.hidden).length, 60);
  assert.ok(page.rows.filter(row => !row.hidden).every(row => row.dataset.allocator === allocator));
  const destination = new URL(page.window.location.href);
  assert.equal(destination.searchParams.get("allocator"), allocator);
  assert.equal(destination.searchParams.get("review"), "1");
  assert.equal(destination.hash, "#evidence");
  const reloaded = load(page.window.location.href);
  assert.equal(reloaded.filter.value, allocator);
  assert.equal(reloaded.count.textContent, "60 of 120 rows shown");
  assert.equal(reloaded.disclosure.open, true);
}
page.filter.value = "all";
page.listeners.change();
assert.equal(new URL(page.window.location.href).searchParams.has("allocator"), false);
assert.equal(page.rows.filter(row => !row.hidden).length, 120);
assert.equal(load("https://example.test/?allocator=unknown#evidence").count.textContent, "120 of 120 rows shown");
page.window.location.href = "https://example.test/?allocator=Default#evidence";
page.listeners.popstate();
assert.equal(page.filter.value, "Default");
assert.equal(page.count.textContent, "60 of 120 rows shown");
for (const section of ["research", "conditions", "evidence", "sources", "method"]) {
  assert.ok(markup.includes(`id="${section}"`));
}
assert.ok(markup.includes("I built the experiment-pipeline and portal workflow"));
assert.ok(!markup.includes("clinical outcome"));
console.log("PASS: reviewer sections, 120 original rows, allocator filtering, shareable selections, reload, invalid selection, and history navigation");
