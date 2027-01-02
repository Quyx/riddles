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

/** Render the generated letters as accessible grid rows.
 * @param {string[]} grid
 * @param {number} gridSize
 */
function renderGrid(grid, gridSize) {
  gridElement.replaceChildren();
  gridElement.style.setProperty("--grid-size", gridSize);
  gridElement.setAttribute(
    "aria-label",
    `${gridSize} mal ${gridSize} Wortgitter generiert`,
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

/** Stop the active worker and restore form controls.
 * @param {Worker} worker
 */
function stopSearch(worker = activeWorker) {
  if (!worker || worker !== activeWorker) return;
  activeWorker = null;
  worker.terminate();
  statusMessage.classList.remove("is-searching");
  form.querySelector('button[type="submit"]').disabled = false;
  wordInput.disabled = false;
  cancelButton.hidden = true;
}

/** Build the riddle data from form fields and the current solution.
 * @returns {object | null}
 */
function createRiddleData() {
  const title = titleInput.value.trim();
  if (!title) {
    statusMessage.textContent = "Gib einen Titel für dein Rätsel an.";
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

/** Encode riddle JSON as URL-safe base64.
 * @param {object} riddle
 * @returns {string}
 */
function encodeRiddle(riddle) {
  const bytes = new TextEncoder().encode(JSON.stringify(riddle));
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(
      ...bytes.subarray(offset, offset + chunkSize),
    );
  }
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

/** Turn a title into a safe download filename.
 * @param {string} title
 * @returns {string}
 */
function getSafeFilename(title) {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "") || "word-salad"
  );
}

/** Validate the word list and start a grid search.
 */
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
    statusMessage.style.color = "red";
    statusMessage.textContent = "Gib mindestens ein Wort ein.";
    return;
  }
  if (words.some((word) => !/^[A-Z]+$/.test(word))) {
    statusMessage.style.color = "red";
    statusMessage.textContent =
      "Wörter dürfen nur die Buchstaben A-Z enthalten.";
    return;
  }
  if (!titleInput.value.trim()) {
    statusMessage.style.color = "red";
    statusMessage.textContent = "Gib einen Titel für dein Rätsel an.";
    titleInput.focus();
    return;
  }

  const submitButton = form.querySelector('button[type="submit"]');
  submitButton.disabled = true;
  wordInput.disabled = true;
  cancelButton.hidden = false;
  statusMessage.style.color = "black";
  statusMessage.textContent =
    "Die Seite nicht schließen. Nach Gitter wird gesucht";
  statusMessage.classList.add("is-searching");

  let worker;
  try {
    worker = new Worker(new URL("./grid_search_worker.js", import.meta.url), {
      type: "module",
    });
    activeWorker = worker;
    /** Save and display a successful search result. */
    worker.addEventListener("message", ({ data }) => {
      if (worker !== activeWorker) return;
      stopSearch(worker);
      if (!data.grid) {
        statusMessage.textContent = "Konnte kein passendes Gitter finden.";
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
      statusMessage.textContent = `${data.gridSize} mal ${data.gridSize} Gitter gefunden.`;
    });
    /** Report worker failures and restore the form. */
    worker.addEventListener("error", (event) => {
      if (worker !== activeWorker) return;
      event.preventDefault();
      stopSearch(worker);
      statusMessage.textContent = `Gittersuche fehlgeschagen: ${event.message || "Ein unbekannter Fehler ist aufgetreten."}`;
    });
    /** Report unreadable worker messages. */
    worker.addEventListener("messageerror", () => {
      if (worker !== activeWorker) return;
      stopSearch(worker);
      statusMessage.textContent =
        "Etwas ist schiefgelaufen. Gittersuche gab Daten zurück, die nicht richtig interpretiert werden können.";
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
    statusMessage.textContent = `Konnte Gittersuche nicht starten: ${error.message}`;
  }
});

/** Cancel the active grid search.
 */
cancelButton.addEventListener("click", () => {
  if (!activeWorker) return;
  stopSearch();
  statusMessage.textContent = "Gittersuche abgebrochen.";
});

/** Invalidate a generated solution when the word list changes.
 */
wordInput.addEventListener("input", () => {
  if (!currentSolution) return;
  currentSolution = null;
  resultSection.hidden = true;
  shareControls.hidden = true;
  statusMessage.textContent =
    "Die Wörter haben sich geändert. Suche ein neues Gitter vor dem Speichern.";
});

/** Hide stale share links when riddle details change.
 */
for (const input of [titleInput, authorInput]) {
  input.addEventListener("input", () => {
    shareControls.hidden = true;
    shareStatus.textContent = "";
  });
}

/** Download the current riddle as JSON.
 */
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
  statusMessage.textContent = "Rätsel JSON heruntergeladen.";
});

/** Build a share URL from the current riddle data.
 */
document.getElementById("create-share-link").addEventListener("click", () => {
  if (!currentSolution) return;
  const riddle = createRiddleData();
  if (!riddle) return;

  const shareUrl = new URL("../", window.location.href);
  shareUrl.hash = `riddle=${encodeRiddle(riddle)}`;
  shareLinkInput.value = shareUrl.href;
  shareControls.hidden = false;
  shareStatus.textContent =
    "Der Link enthält alle Daten des Rätsels, darum können die Links schnell groß werden.";
});

/** Copy the share URL, or select it for manual copying.
 */
document
  .getElementById("copy-share-link")
  .addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(shareLinkInput.value);
      shareStatus.textContent = "Link kopiert.";
    } catch (error) {
      shareStatus.textContent = `Konnte Link nicht kopieren: ${error.message}  Markiere den Linktext und kopiere manuell.`;
      shareLinkInput.focus();
      shareLinkInput.select();
    }
  });

/** Stop any running search when leaving the page.
 */
window.addEventListener("pagehide", () => stopSearch());
