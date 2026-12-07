"use strict";

const allocatorFilter = document.getElementById("allocator-filter");
const records = [...document.querySelectorAll("#records tbody tr")];
const rowCount = document.getElementById("row-count");

const supportedAllocators = new Set(["all", "Default", "Dynamic"]);

function renderRecords() {
  let visibleCount = 0;
  for (const record of records) {
    const visible = allocatorFilter.value === "all" || record.dataset.allocator === allocatorFilter.value;
    record.hidden = !visible;
    if (visible) visibleCount += 1;
  }
  rowCount.textContent = `${visibleCount} of ${records.length} rows shown`;
}

function restoreSelection() {
  const selection = new URL(window.location.href).searchParams.get("allocator");
  allocatorFilter.value = supportedAllocators.has(selection) ? selection : "all";
  renderRecords();
  if (supportedAllocators.has(selection)) {
    document.getElementById("numeric-records").open = true;
  }
}

allocatorFilter.addEventListener("change", () => {
  renderRecords();
  const destination = new URL(window.location.href);
  if (allocatorFilter.value === "all") {
    destination.searchParams.delete("allocator");
  } else {
    destination.searchParams.set("allocator", allocatorFilter.value);
  }
  window.history.replaceState(window.history.state, "", destination.href);
});

window.addEventListener("popstate", restoreSelection);
restoreSelection();
