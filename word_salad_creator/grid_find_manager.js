const form = document.getElementById("creator-form");
const titleInput = document.getElementById("creator-title");
const authorInput = document.getElementById("creator-author");
const wordInput = document.getElementById("words");
const statusMessage = document.getElementById("creator-status");
const cancelButton = document.getElementById("cancel-search");
const resultSection = document.getElementById("creator-result");
const gridElement = document.getElementById("riddle-grid");
const wordsList = document.getElementById("creator-words-list");
const shareControls = document.getElementById("share-link-controls");
const shareLinkInput = document.getElementById("share-link");
const shareStatus = document.getElementById("share-status");

let activeWorker = null;
let currentSolution = null;

function renderGrid(grid, gridSize) {
  gridElement.replaceChildren();
  gridElement.style.setProperty("--grid-size", gridSize);
  gridElement.setAttribute(
    "aria-label",
    `Generated word salad grid, ${gridSize} by ${gridSize}`,
  );

  for (let row = 0; row < gridSize; row++) {
    const rowElement = document.createElement("div");
    rowElement.className = "riddle-row";
    rowElement.setAttribute("role", "row");

    for (let column = 0; column < gridSize; column++) {
      const cell = document.createElement("div");
      cell.className = "riddle-cell";
      cell.setAttribute("role", "cell");
      cell.textContent = grid[row * gridSize + column];
      rowElement.append(cell);
    }

    gridElement.append(rowElement);
  }
}

function stopSearch(worker = activeWorker) {
  if (!worker || worker !== activeWorker) return;
  activeWorker = null;
  worker.terminate();
  statusMessage.classList.remove("is-searching");
  form.querySelector('button[type="submit"]').disabled = false;
  wordInput.disabled = false;
  cancelButton.hidden = true;
}

function createRiddleData() {
  const title = titleInput.value.trim();
  if (!title) {
    statusMessage.textContent = "Enter a title for this riddle.";
    titleInput.focus();
    return null;
  }

  return {
    title,
    author: authorInput.value.trim(),
    grid_size: currentSolution.gridSize,
    grid: currentSolution.grid.join(""),
    words: currentSolution.words,
    word_paths: currentSolution.wordPaths,
  };
}

function encodeRiddle(riddle) {
  const bytes = new TextEncoder().encode(JSON.stringify(riddle));
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
  }
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

function getSafeFilename(title) {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "word-salad"
  );
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (activeWorker) return;

  resultSection.hidden = true;
  shareControls.hidden = true;
  shareStatus.textContent = "";
  currentSolution = null;
  statusMessage.textContent = "";

  const words = wordInput.value
    .trim()
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((word) => word.toUpperCase());

  if (words.length === 0) {
    statusMessage.textContent = "Enter at least one word.";
    return;
  }
  if (words.some((word) => !/^[A-Z]+$/.test(word))) {
    statusMessage.textContent = "Words can contain letters A-Z only.";
    return;
  }
  if (!titleInput.value.trim()) {
    statusMessage.textContent = "Enter a title for this riddle.";
    titleInput.focus();
    return;
  }

  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  wordInput.disabled = true;
  cancelButton.hidden = false;
  statusMessage.textContent = "Searching for a grid";
  statusMessage.classList.add("is-searching");

  let worker;
  try {
    worker = new Worker(new URL("./grid_search_worker.js", import.meta.url), {
      type: "module",
    });
    activeWorker = worker;
    worker.addEventListener("message", ({ data }) => {
      if (worker !== activeWorker) return;
      stopSearch(worker);
      if (!data.grid) {
        statusMessage.textContent = "No grid could be found for those words.";
        return;
      }

      currentSolution = {
        grid: data.grid,
        gridSize: data.gridSize,
        words,
        wordPaths: data.wordPaths,
      };
      renderGrid(data.grid, data.gridSize);
      wordsList.replaceChildren();
      for (const word of words) {
        const item = document.createElement("li");
        item.textContent = word;
        wordsList.append(item);
      }
      resultSection.hidden = false;
      statusMessage.textContent = `Found a ${data.gridSize} by ${data.gridSize} grid.`;
    });
    worker.addEventListener("error", (event) => {
      if (worker !== activeWorker) return;
      event.preventDefault();
      stopSearch(worker);
      statusMessage.textContent = `Grid search failed: ${event.message || "An unexpected worker error occurred."}`;
    });
    worker.addEventListener("messageerror", () => {
      if (worker !== activeWorker) return;
      stopSearch(worker);
      statusMessage.textContent = "Grid search returned data that could not be read.";
    });
    worker.postMessage({ words });
  } catch (error) {
    if (worker) stopSearch(worker);
    else {
      submitButton.disabled = false;
      wordInput.disabled = false;
    }
    cancelButton.hidden = true;
    statusMessage.classList.remove("is-searching");
    statusMessage.textContent = `Unable to start grid search: ${error.message}`;
  }
});

cancelButton.addEventListener("click", () => {
  if (!activeWorker) return;
  stopSearch();
  statusMessage.textContent = "Grid search cancelled.";
});

wordInput.addEventListener("input", () => {
  if (!currentSolution) return;
  currentSolution = null;
  resultSection.hidden = true;
  shareControls.hidden = true;
  statusMessage.textContent = "Words changed. Find a new grid before saving.";
});

for (const input of [titleInput, authorInput]) {
  input.addEventListener("input", () => {
    shareControls.hidden = true;
    shareStatus.textContent = "";
  });
}

document.getElementById("download-riddle").addEventListener("click", () => {
  if (!currentSolution) return;
  const riddle = createRiddleData();
  if (!riddle) return;

  const blob = new Blob([`${JSON.stringify(riddle, null, 2)}\n`], {
    type: "application/json",
  });
  const downloadUrl = URL.createObjectURL(blob);
  const downloadLink = document.createElement("a");
  downloadLink.href = downloadUrl;
  downloadLink.download = `${getSafeFilename(riddle.title)}.json`;
  document.body.append(downloadLink);
  downloadLink.click();
  downloadLink.remove();
  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
  statusMessage.textContent = "Riddle JSON downloaded.";
});

document
  .getElementById("create-share-link")
  .addEventListener("click", () => {
    if (!currentSolution) return;
    const riddle = createRiddleData();
    if (!riddle) return;

    const shareUrl = new URL("../", window.location.href);
    shareUrl.hash = `riddle=${encodeRiddle(riddle)}`;
    shareLinkInput.value = shareUrl.href;
    shareControls.hidden = false;
    shareStatus.textContent =
      "The link contains the complete riddle data. Long riddles may create long links.";
  });

document.getElementById("copy-share-link").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(shareLinkInput.value);
    shareStatus.textContent = "Share link copied.";
  } catch (error) {
    shareStatus.textContent = `Unable to copy the link: ${error.message} Select and copy the link above.`;
    shareLinkInput.focus();
    shareLinkInput.select();
  }
});

window.addEventListener("pagehide", () => stopSearch());
