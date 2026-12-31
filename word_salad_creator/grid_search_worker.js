import { find_grid } from "./find_grid.js";

self.addEventListener("message", ({ data }) => {
  const [grid, wordPaths, gridSize] = find_grid(data.words);
  self.postMessage({
    grid: grid || null,
    wordPaths: wordPaths || null,
    gridSize,
  });
});
