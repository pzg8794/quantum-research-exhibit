"use strict";

const allocatorFilter = document.getElementById("allocator-filter");
const records = [...document.querySelectorAll("#records tbody tr")];
const rowCount = document.getElementById("row-count");

allocatorFilter.addEventListener("change", () => {
  let visibleCount = 0;
  for (const record of records) {
    const visible = allocatorFilter.value === "all" || record.dataset.allocator === allocatorFilter.value;
    record.hidden = !visible;
    if (visible) visibleCount += 1;
  }
  rowCount.textContent = `${visibleCount} of ${records.length} rows shown`;
});
