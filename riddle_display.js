const riddleSelect = document.getElementById("riddle-select");
const statusMessage = document.getElementById("riddle-status");
const details = document.getElementById("riddle-details");
const title = document.getElementById("riddle-title");
const author = document.getElementById("riddle-author");
const gridElement = document.getElementById("riddle-grid");
const wordLengths = document.getElementById("word-lengths");
const exportButton = document.getElementById("export-riddle");
const shareRiddleButton = document.getElementById("share-riddle");
const riddleActionStatus = document.getElementById("riddle-action-status");
const selectionStatus = document.getElementById("selection-status");
const timerElement = document.getElementById("riddle-timer");
const resultElement = document.getElementById("riddle-result");
const finalTimeElement = document.getElementById("riddle-final-time");
const shareButton = document.getElementById("share-result");
const shareStatus = document.getElementById("share-status");
const svgNamespace = "http://www.w3.org/2000/svg";

const pageStartedAt = performance.now();
let currentLetters = [];
let currentWords = [];
let remainingUsesPerCell = [];
let selectedCells = [];
let activePointerId = null;
let pointerPosition = null;
let selectionSvg;
let currentRiddle;
let riddleStartedAt = pageStartedAt;
let timerInterval = null;
let finalElapsedTime = null;
let hasStartedFirstRiddle = false;

/** Fetch JSON and reject failed responses.
 * @param {string} url
 * @returns {Promise<unknown>}
 */
async function fetchJson(url) {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error(`Konnte ${url} nicht laden: ${response.status}`);
  }
  return response.json();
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

/** Create a share URL for a riddle.
 * @param {object} riddle
 * @returns {string}
 */
function createRiddleShareLink(riddle) {
  const shareUrl = new URL(window.location.href);
  shareUrl.hash = `riddle=${encodeRiddle(riddle)}`;
  return shareUrl.href;
}

/** Download the current riddle in the creator's JSON format.
 */
function exportRiddle() {
  if (!currentRiddle) return;

  let downloadUrl;
  let downloadLink;
  try {
    const blob = new Blob([`${JSON.stringify(currentRiddle, null, 2)}\n`], {
      type: "application/json",
    });
    downloadUrl = URL.createObjectURL(blob);
    downloadLink = document.createElement("a");
    downloadLink.href = downloadUrl;
    downloadLink.download = `${getSafeFilename(currentRiddle.title)}.json`;
    document.body.append(downloadLink);
    downloadLink.click();
    downloadLink.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    riddleActionStatus.textContent = "Rätsel heruntergeladen.";
  } catch (error) {
    downloadLink?.remove();
    if (downloadUrl) URL.revokeObjectURL(downloadUrl);
    riddleActionStatus.textContent = `Rätsel konnte nicht heruntergeladen werden: ${error.message}`;
  }
}

/** Decode riddle data from the URL fragment.
 * @returns {{ present: boolean, riddle: object | null }}
 */
function decodeSharedRiddle() {
  const encoded = new URLSearchParams(location.hash.slice(1)).get("riddle");
  if (encoded === null) return { present: false, riddle: null };

  const base64 = encoded.replaceAll("-", "+").replaceAll("_", "/");
  const binary = atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4));
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return {
    present: true,
    riddle: JSON.parse(new TextDecoder().decode(bytes)),
  };
}

/** Validate riddle fields and every word path.
 * @param {object} riddle
 */
function validateRiddle(riddle) {
  if (typeof riddle.title !== "string")
    throw new Error("Titel des Rätsels nicht gültig.");
  if (!Number.isInteger(riddle.grid_size) || riddle.grid_size < 1)
    throw new Error("Gittergröße des Rätsels nicht gültig.");
  if (typeof riddle.grid !== "string")
    throw new Error("Gitter des Rätsels nicht gültig.");
  if (Array.from(riddle.grid).length !== riddle.grid_size * riddle.grid_size)
    throw new Error(
      "Gitter des Rätsels passt nicht zu angegebenen Gittergröße.",
    );
  if (
    !Array.isArray(riddle.words) ||
    !riddle.words.every((word) => typeof word === "string")
  )
    throw new Error("Lösungswörter haben ein ungültiges Format.");
  if (
    !Array.isArray(riddle.word_paths) ||
    riddle.word_paths.length !== riddle.words.length
  )
    throw new Error("Rätsel hat ungültige Lösung");

  const letters = Array.from(riddle.grid);
  for (const [wordIndex, word] of riddle.words.entries()) {
    const path = riddle.word_paths[wordIndex];
    if (
      !Array.isArray(path) ||
      path.length !== Array.from(word).length ||
      path.some(
        (
          position, // pos inside grid
        ) =>
          !Number.isInteger(position) ||
          position < 0 ||
          position >= letters.length,
      ) ||
      new Set(path).size !== path.length || // only unique positions in path
      path
        .map((position) => letters[position])
        .join("")
        .toLocaleUpperCase() !== Array.from(word).join("").toLocaleUpperCase() // path is correct
    ) {
      throw new Error(`Rätsel hat eine ungültige Lösung für: "${word}".`);
    }
  }
}

/** Create one selectable grid cell.
 * @param {number} position
 * @param {string} letter
 * @returns {HTMLDivElement}
 */
function createCellElement(position, letter) {
  const cell = document.createElement("div");
  cell.className = "riddle-cell";
  cell.dataset.cellIndex = position;
  const hitbox = document.createElement("button");
  hitbox.className = "letter-hitbox";
  hitbox.type = "button";
  hitbox.dataset.cellIndex = position;
  hitbox.textContent = letter;
  cell.append(hitbox);
  return cell;
}

/** Build a row of grid cells.
 * @param {number} row
 * @param {number} gridSize
 * @param {string[]} currentLetters
 * @returns {HTMLDivElement}
 */
function createRowElement(row, gridSize, currentLetters) {
  const rowElement = document.createElement("div");
  rowElement.className = "riddle-row";
  for (let column = 0; column < gridSize; column++) {
    const position = row * gridSize + column;
    const letter = currentLetters[position];
    rowElement.append(createCellElement(position, letter));
  }
  return rowElement;
}

/** Reset game state and render a riddle.
 * @param {object} riddle
 */
function renderRiddle(riddle) {
  validateRiddle(riddle);

  currentRiddle = riddle;
  currentLetters = Array.from(riddle.grid);
  currentWords = riddle.words
    .map((word, index) => ({
      word: word.toUpperCase(),
      path: riddle.word_paths[index],
      found: false,
      revealedLetters: 0,
    }))
    .sort((first, second) => first.word.localeCompare(second.word));
  remainingUsesPerCell = Array(riddle.grid_size ** 2).fill(0);
  for (const entry of currentWords) {
    for (const position of entry.path) {
      remainingUsesPerCell[position] += 1;
    }
  }
  selectedCells = [];
  activePointerId = null;
  pointerPosition = null;

  title.textContent = riddle.title;
  author.textContent = riddle.author ? `by ${riddle.author}` : "";
  setSelectionStatus("");
  resultElement.hidden = true;
  shareStatus.textContent = "";
  riddleActionStatus.textContent = "";
  finalElapsedTime = null;
  startTimer();
  // empty grid and words
  gridElement.replaceChildren();
  wordLengths.replaceChildren();
  gridElement.style.setProperty("--grid-size", riddle.grid_size);

  // create grid
  for (let row = 0; row < riddle.grid_size; row++) {
    gridElement.append(createRowElement(row, riddle.grid_size, currentLetters));
  }

  // selection display element
  selectionSvg = document.createElementNS(svgNamespace, "svg");
  selectionSvg.classList.add("selection-line");
  gridElement.append(selectionSvg);

  currentWords.forEach((entry, index) => {
    const clue = document.createElement("li");
    clue.className = "word-clue";
    const answer = document.createElement("span");
    answer.className = "word-answer";
    answer.setAttribute("aria-hidden", "true");
    answer.textContent = entry.word;
    const length = document.createElement("button");
    length.className = "word-length";
    length.type = "button";
    length.setAttribute(
      "aria-label",
      `Decke einen Buchstab dieses ${Array.from(entry.word).length}-buchstabigen Wortes auf.`,
    );
    length.textContent = Array.from(entry.word).length;
    length.addEventListener("click", () => revealNextLetter(entry));
    clue.append(answer, length);
    wordLengths.append(clue);
    entry.clueElement = wordLengths.children[index];
  });

  details.hidden = false;
}

/** Update the selection feedback text and state class.
 * @param {string} message
 */
function setSelectionStatus(message) {
  selectionStatus.textContent = message;
  selectionStatus.className = message
    ? `is-${message.toLowerCase().replaceAll(" ", "-")}`
    : "";
}

/** Find a grid letter under a pointer position.
 * @param {number} x
 * @param {number} y
 * @returns {HTMLButtonElement | null}
 */
function getHitboxAtPoint(x, y) {
  const element = document.elementFromPoint(x, y);
  const hitbox = element?.closest(".letter-hitbox");
  return hitbox && gridElement.contains(hitbox) ? hitbox : null;
}

/** Check if two grid positions touch, including diagonals.
 * @param {number} firstPosition
 * @param {number} secondPosition
 * @returns {boolean}
 */
function isAdjacent(firstPosition, secondPosition) {
  const gridSize = Math.sqrt(currentLetters.length);
  const rowDifference = Math.abs(
    Math.floor(firstPosition / gridSize) -
      Math.floor(secondPosition / gridSize),
  );
  const columnDifference = Math.abs(
    (firstPosition % gridSize) - (secondPosition % gridSize),
  );
  return rowDifference <= 1 && columnDifference <= 1;
}

/** Get the gradient color for a selected letter index.
 * @param {number} letterIndex
 * @returns {string}
 */
function selectionColorAt(letterIndex) {
  const stops = [
    { letter: 0, color: [76, 175, 80] },
    { letter: 4, color: [33, 150, 243] },
    { letter: 9, color: [224, 64, 251] },
    { letter: 14, color: [244, 67, 54] },
  ];
  const boundedIndex = Math.min(letterIndex, stops.at(-1).letter);
  const stopIndex = stops.findIndex(
    (stop, index) =>
      index < stops.length - 1 && boundedIndex <= stops[index + 1].letter,
  );
  const first = stops[Math.max(0, stopIndex)];
  const second = stops[Math.max(1, stopIndex + 1)];
  const progress =
    (boundedIndex - first.letter) / (second.letter - first.letter);
  const color = first.color.map((channel, index) =>
    Math.round(channel + (second.color[index] - channel) * progress),
  );
  return `rgb(${color.join(", ")})`;
}

/** Redraw the selected path and active pointer line.
 */
function updateSelectionLine() {
  if (!selectionSvg) return;

  selectionSvg.replaceChildren();
  const gridBounds = gridElement.getBoundingClientRect();
  selectionSvg.setAttribute(
    "viewBox",
    `0 0 ${gridBounds.width} ${gridBounds.height}`,
  );
  selectionSvg.setAttribute("width", gridBounds.width);
  selectionSvg.setAttribute("height", gridBounds.height);

  const points = selectedCells.map((position) => {
    const cell = gridElement.querySelector(
      `.riddle-cell[data-cell-index="${position}"]`,
    );
    const bounds = cell.getBoundingClientRect();
    return `${bounds.left + bounds.width / 2 - gridBounds.left},${bounds.top + bounds.height / 2 - gridBounds.top}`;
  });

  if (activePointerId !== null && pointerPosition && selectedCells.length > 0) {
    const lastPosition = selectedCells[selectedCells.length - 1];
    const pointerHitbox = getHitboxAtPoint(
      pointerPosition.x,
      pointerPosition.y,
    );
    if (Number(pointerHitbox?.dataset.cellIndex) !== lastPosition) {
      points.push(
        `${pointerPosition.x - gridBounds.left},${pointerPosition.y - gridBounds.top}`,
      );
    }
  }

  if (points.length < 2) return;

  const firstHitbox = gridElement.querySelector(
    `.letter-hitbox[data-cell-index="${selectedCells[0]}"]`,
  );
  const defs = document.createElementNS(svgNamespace, "defs");
  const lineWidth = firstHitbox.getBoundingClientRect().width;
  selectionSvg.append(defs);

  for (let index = 0; index < points.length - 1; index += 1) {
    const [x1, y1] = points[index].split(",");
    const [x2, y2] = points[index + 1].split(",");
    const gradient = document.createElementNS(svgNamespace, "linearGradient");
    const gradientId = `selection-gradient-${index}`;
    gradient.setAttribute("id", gradientId);
    gradient.setAttribute("gradientUnits", "userSpaceOnUse");
    gradient.setAttribute("x1", x1);
    gradient.setAttribute("y1", y1);
    gradient.setAttribute("x2", x2);
    gradient.setAttribute("y2", y2);
    for (const [offset, color] of [
      ["0%", selectionColorAt(index)],
      ["100%", selectionColorAt(index + 1)],
    ]) {
      const stop = document.createElementNS(svgNamespace, "stop");
      stop.setAttribute("offset", offset);
      stop.setAttribute("stop-color", color);
      gradient.append(stop);
    }
    defs.append(gradient);

    const line = document.createElementNS(svgNamespace, "line");
    line.setAttribute("x1", x1);
    line.setAttribute("y1", y1);
    line.setAttribute("x2", x2);
    line.setAttribute("y2", y2);
    line.setAttribute("stroke", `url(#${gradientId})`);
    line.setAttribute("stroke-width", lineWidth);
    line.setAttribute("stroke-linecap", "round");
    selectionSvg.append(line);
  }
}

/** Add or undo one cell in the current selection.
 * @param {HTMLButtonElement | null} hitbox
 * @returns {boolean} whether the selection changed
 */
function extendSelection(hitbox) {
  if (!hitbox || hitbox.disabled) return false;

  const position = Number(hitbox.dataset.cellIndex);
  const lastIndex = selectedCells.length - 1;
  const lastPosition = selectedCells[lastIndex];

  if (lastIndex > 0 && position === selectedCells[lastIndex - 1]) {
    selectedCells.pop();
    return true;
  }

  if (selectedCells.includes(position) || !isAdjacent(lastPosition, position)) {
    return false;
  }

  selectedCells.push(position);
  return true;
}

/** Remove all selected cells and redraw the path.
 */
function clearSelection() {
  selectedCells = [];
  updateSelectionLine();
}

/** Keep the selected path through the given cell.
 * @param {number} index
 */
function truncateSelectionAt(index) {
  selectedCells = selectedCells.slice(0, index + 1);
}

/** Compare two grid paths in order.
 * @param {number[]} first
 * @param {number[]} second
 * @returns {boolean}
 */
function samePath(first, second) {
  return (
    first.length === second.length &&
    first.every((position, index) => position === second[index])
  );
}

/** Check a completed pointer path against the remaining words.
 */
function finishSelection() {
  activePointerId = null;
  pointerPosition = null;

  if (selectedCells.length === 1) {
    setSelectionStatus("");
    clearSelection();
    return;
  }

  const selectedPath = selectedCells.slice();
  const selectedWord = selectedPath
    .map((position) => currentLetters[position])
    .join("")
    .toLocaleUpperCase();

  if (selectedPath.length > 0) {
    const alreadyFound = currentWords.some(
      (entry) =>
        entry.found &&
        (samePath(entry.path, selectedPath) ||
          entry.word.toLocaleUpperCase() === selectedWord),
    );
    const matchingWord = currentWords.find(
      (entry) =>
        !entry.found && entry.word.toLocaleUpperCase() === selectedWord,
    );

    if (alreadyFound) {
      setSelectionStatus("Bereits gefunden.");
    } else if (matchingWord) {
      matchingWord.found = true;
      setSelectionStatus("Korrekt!");
      revealWord(matchingWord);
      clearSelection();
      return;
    } else {
      setSelectionStatus("Nicht Teil der Lösung.");
    }
  }

  updateSelectionLine();
}

/** Mark a found word and release cells no longer used by other words.
 * @param {object} entry
 */
function revealWord(entry) {
  entry.clueElement.classList.add("is-found");
  entry.clueElement
    .querySelector(".word-answer")
    .removeAttribute("aria-hidden");
  entry.clueElement
    .querySelector(".word-length")
    .setAttribute("aria-hidden", "true");
  for (const position of entry.path) {
    remainingUsesPerCell[position] -= 1;
    if (remainingUsesPerCell[position] === 0) {
      const hitbox = gridElement.querySelector(
        `.letter-hitbox[data-cell-index="${position}"]`,
      );
      hitbox.textContent = "";
      hitbox.disabled = true;
    }
  }
  if (currentWords.every((word) => word.found)) finishRiddle();
}

/** Format elapsed milliseconds as minutes and seconds.
 * @param {number} milliseconds
 * @returns {string}
 */
function formatElapsedTime(milliseconds) {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const seconds = totalSeconds % 60;
  const minutes = Math.floor(totalSeconds / 60);
  return `${String(minutes).padStart(2, "0")}m ${String(seconds).padStart(2, "0")}s`;
}

/** Refresh the visible elapsed time.
 */
function updateTimer() {
  timerElement.textContent = `Zeit: ${formatElapsedTime(performance.now() - riddleStartedAt)}`;
}

/** Start or restart the clock for the active riddle.
 */
function startTimer() {
  if (timerInterval !== null) clearInterval(timerInterval);
  riddleStartedAt = hasStartedFirstRiddle ? performance.now() : pageStartedAt;
  hasStartedFirstRiddle = true;
  updateTimer();
  timerInterval = setInterval(updateTimer, 1000);
}

/** Freeze the clock and show the completion result.
 */
function finishRiddle() {
  finalElapsedTime = performance.now() - riddleStartedAt;
  clearInterval(timerInterval);
  timerInterval = null;
  const formattedTime = formatElapsedTime(finalElapsedTime);
  timerElement.textContent = `Zeit: ${formattedTime}`;
  finalTimeElement.textContent = formattedTime;
  setSelectionStatus("");
  resultElement.hidden = false;
}

/** Count each revealed letter as one hint.
 * @returns {number}
 */
function getHintCount() {
  return currentWords.reduce(
    (count, entry) => count + entry.revealedLetters,
    0,
  );
}

/** Format the final duration for a copied result.
 * @param {number} milliseconds
 * @returns {string}
 */
function formatShareDuration(milliseconds) {
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, "0");
  return `${minutes}m ${seconds}s`;
}

/** Reveal one more letter in a word clue.
 * @param {object} entry
 */
function revealNextLetter(entry) {
  if (entry.found) return;

  const letters = Array.from(entry.word);
  entry.revealedLetters = Math.min(entry.revealedLetters + 1, letters.length);
  const length = entry.clueElement.querySelector(".word-length");
  length.textContent =
    letters.slice(0, entry.revealedLetters).join("") +
    "_".repeat(letters.length - entry.revealedLetters);
  length.setAttribute(
    "aria-label",
    `${entry.revealedLetters} von ${letters.length} Buchstaben aufgedeckt`,
  );
  length.disabled = entry.revealedLetters === letters.length;
}

/** Copy the completed result details to the clipboard.
 */
shareButton.addEventListener("click", async () => {
  if (!currentRiddle || finalElapsedTime === null) return;

  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error(
        "Zugriff auf Zwischenablage verweigert oder nicht möglich.",
      );
    }
    const hintCount = getHintCount();
    const resultText = [
      "Wörtergitter",
      `*${currentRiddle.title}*`,
      currentRiddle.author
        ? `(von ${currentRiddle.author})`
        : "(kein Autor angegeben)",
      `gelöst in ⌛${formatShareDuration(finalElapsedTime)}, ` +
        `❓${hintCount} Hinweis${hintCount === 1 ? "" : "e"} benutzt`,
      "",
      "Versuche es selbst!",
      createRiddleShareLink(currentRiddle),
    ].join("\n");
    await navigator.clipboard.writeText(resultText);
    shareStatus.textContent = "Ergebnis in Zwischenablage kopiert.";
  } catch (error) {
    shareStatus.textContent = `Konnte Ergebnis nicht kopieren: ${error.message}`;
  }
});

/** Download the displayed riddle.
 */
exportButton.addEventListener("click", exportRiddle);

/** Create and copy a riddle share link.
 */
shareRiddleButton.addEventListener("click", async () => {
  if (!currentRiddle) return;

  try {
    if (!navigator.clipboard?.writeText) {
      throw new Error(
        "Zugriff auf Zwischenablage verweigert oder nicht möglich.",
      );
    }
    await navigator.clipboard.writeText(createRiddleShareLink(currentRiddle));
    riddleActionStatus.textContent = "Link kopiert.";
  } catch (error) {
    riddleActionStatus.textContent = `Konnte Link nicht kopieren: ${error.message}`;
  }
});

/** Begin dragging a path from the letter under the pointer.
 */
gridElement.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !event.isPrimary) return;
  const hitbox = getHitboxAtPoint(event.clientX, event.clientY);
  if (!hitbox) return;

  const position = Number(hitbox.dataset.cellIndex);
  const selectedIndex = selectedCells.indexOf(position);
  if (hitbox.disabled && selectedIndex === -1) return;

  event.preventDefault();
  activePointerId = event.pointerId;
  pointerPosition = { x: event.clientX, y: event.clientY };
  if (selectedIndex === -1) {
    clearSelection();
    selectedCells = [position];
  } else {
    truncateSelectionAt(selectedIndex);
  }
  setSelectionStatus("");
  gridElement.setPointerCapture(event.pointerId);
  updateSelectionLine();
});

/** Extend the path as the pointer crosses letter cells.
 */
gridElement.addEventListener("pointermove", (event) => {
  if (event.pointerId !== activePointerId) return;
  pointerPosition = { x: event.clientX, y: event.clientY };
  extendSelection(getHitboxAtPoint(event.clientX, event.clientY));
  updateSelectionLine();
});

/** Validate the selected path when the pointer is released.
 */
gridElement.addEventListener("pointerup", (event) => {
  if (event.pointerId === activePointerId) finishSelection();
});

/** Clear transient pointer state after an interrupted gesture.
 */
gridElement.addEventListener("pointercancel", (event) => {
  if (event.pointerId !== activePointerId) return;
  activePointerId = null;
  pointerPosition = null;
  if (selectedCells.length === 1) {
    clearSelection();
  } else {
    updateSelectionLine();
  }
});

/** Keep the selection overlay aligned after resizing.
 */
window.addEventListener("resize", updateSelectionLine);

/** Load and display one catalog riddle.
 * @param {string} fileName
 */
async function showRiddle(fileName) {
  statusMessage.textContent = "Rätsel wird geladen...";
  details.hidden = true;

  try {
    const riddle = await fetchJson(`./salads/${encodeURIComponent(fileName)}`);
    renderRiddle(riddle);
    statusMessage.textContent = "";
  } catch (error) {
    statusMessage.textContent = `Konnte Rätsel nicht laden: ${error.message}`;
  }
}

/** Load the catalog, then display a shared or selected riddle.
 */
async function loadRiddles() {
  let sharedLink = { present: false, riddle: null };
  let sharedError = null;
  try {
    sharedLink = decodeSharedRiddle();
  } catch (error) {
    sharedError = error;
  }

  let catalogError = null;
  try {
    const catalog = await fetchJson("./salads/index.json");
    if (!Array.isArray(catalog.riddles) || catalog.riddles.length === 0) {
      throw new Error("Rätsel Katalog ist leer oder falsch formatiert.");
    }

    riddleSelect.replaceChildren();
    const placeHolder = new Option(
      "Spiele ein Rätsel aus dem Katalog",
      "",
      true,
      true,
    );
    placeHolder.disabled = true;
    placeHolder.hidden = true;
    riddleSelect.append(placeHolder);
    for (const fileName of catalog.riddles) {
      if (typeof fileName !== "string" || !fileName.endsWith(".json")) {
        throw new Error(
          "Der Rätsel Katalog beinhaltet einen falschen Dateinamen.",
        );
      }
      const option = document.createElement("option");
      const riddle = await fetchJson(
        `./salads/${encodeURIComponent(fileName)}`,
      );
      option.value = fileName;
      option.textContent = riddle.title;
      riddleSelect.append(option);
    }

    riddleSelect.disabled = false;
    /** Display the newly selected catalog riddle. */
    riddleSelect.addEventListener("change", () => {
      showRiddle(riddleSelect.value);
    });
  } catch (error) {
    catalogError = error;
  }

  if (sharedLink.present && !sharedError) {
    try {
      renderRiddle(sharedLink.riddle);
      statusMessage.textContent = catalogError
        ? `Geteiltes Rätsel wurde geladen. Konnte Rätsel Katalog nicht laden: ${catalogError.message}`
        : "Geteiltes Rätsel wurde geladen.";
      return;
    } catch (error) {
      sharedError = error;
    }
  }

  if (!catalogError) {
    //await showRiddle(riddleSelect.value);
  } else {
    statusMessage.textContent = `Konnte Rätsel nicht laden: ${catalogError.message}`;
  }

  if (sharedError) {
    statusMessage.textContent = `Konnte geteiltes Rätsel nicht laden: ${sharedError.message}`;
  }
}

loadRiddles();
