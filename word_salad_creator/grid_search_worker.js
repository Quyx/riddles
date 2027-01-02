import { find_grid } from "./find_grid.js";

/** Find a grid for the submitted words and return the result.
 * @param {MessageEvent<{ words: string[] }>} event
 */
function handleMessage({ data }) {
  const [grid, wordPaths, gridSize] = find_grid(data.words);
  self.postMessage({
    grid: grid || null,
    wordPaths: wordPaths || null,
    gridSize,
  });
}

self.addEventListener("message", handleMessage);
