/** Find every index containing a value.
 * @param {unknown[]} arr
 * @param {unknown} val
 * @returns {number[]}
 */
function getAllIndexes(arr, val) {
  var indexes = [],
    i;
  for (i = 0; i < arr.length; i++) if (arr[i] === val) indexes.push(i);
  return indexes;
}

/** Get valid neighboring positions for a grid cell.
 * @param {number} position
 * @param {number} grid_size
 * @returns {number[]}
 */
function all_cells_around_pos(position, grid_size) {
  const onFirstRow = position < grid_size;
  const onLastRow = position >= (grid_size - 1) * grid_size;
  const onFirstCol = position % grid_size == 0;
  const onLastCol = position % grid_size == grid_size - 1;
  let all_pos = [position];
  let row_above = [];
  let row_below = [];
  if (!onLastCol) all_pos.push(position + 1);
  if (!onFirstCol) all_pos.push(position - 1);
  if (!onFirstRow) {
    row_above = all_pos.map((i) => i - grid_size);
  }
  if (!onLastRow) {
    row_below = all_pos.map((i) => i + grid_size);
  }
  return all_pos.concat(row_above).concat(row_below).slice(1);
}

/** Find neighboring cells that can hold the next letter.
 * @param {number} position
 * @param {string} letter
 * @param {number[]} forbidden_positions
 * @param {(string | number)[]} grid
 * @param {number[][]} cells_around_pos_lookup
 * @returns {number[]}
 */
function possible_next_positions(
  position,
  letter,
  forbidden_positions,
  grid,
  cells_around_pos_lookup,
) {
  const allowed_cells = cells_around_pos_lookup[position].filter(
    (i) => !forbidden_positions.includes(i),
  );
  return allowed_cells
    .filter((i) => grid[i] == letter)
    .concat(allowed_cells.filter((i) => grid[i] == 0));
}

/** Shuffle candidate positions in place.
 * @param {unknown[]} array
 */
function shuffleArray(array) {
  for (var i = array.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var temp = array[i];
    array[i] = array[j];
    array[j] = temp;
  }
}

/** Recursively place each word, undoing choices when they fail.
 * @returns {[(string | number)[] | false, number[][] | false]}
 */
function recursive_grid_search(
  current_grid,
  words,
  grid_size,
  number_letters_left,
  number_cells_left = grid_size * grid_size,
  last_placed_position = 0,
  positions_used_by_word = [],
  word_index = 0,
  letter_index = 0,
  cells_around_pos_lookup,
) {
  if (number_cells_left > number_letters_left) return [false, false];

  const WORD = words[word_index];
  const LETTER = WORD[letter_index];
  let free_pos = [];
  if (letter_index == 0) {
    // start new word
    if (word_index == 0) {
      // very first letter only has to try one triangle
      for (let row = 0; row < grid_size / 2; row++) {
        // Restrict starts to one triangle to reduce symmetry.
        for (let i = row * grid_size; i <= row * (grid_size + 1); i++) {
          free_pos.push(i);
        }
      }
    } else {
      free_pos = getAllIndexes(current_grid, LETTER).concat(
        getAllIndexes(current_grid, 0),
      );
    }
    shuffleArray(free_pos);
  } else {
    // continue old word
    free_pos = cells_around_pos_lookup[last_placed_position].filter(
      (pos) => !positions_used_by_word.includes(pos),
    );
    let free_pos_letter = free_pos.filter((pos) => current_grid[pos] == LETTER);
    shuffleArray(free_pos_letter);
    let free_pos_zero = free_pos.filter((pos) => current_grid[pos] == 0);
    shuffleArray(free_pos_zero);
    free_pos = free_pos_letter.concat(free_pos_zero);
  }
  for (let i = 0; i < free_pos.length; i++) {
    const pos = free_pos[i];
    const pos_was_free = current_grid[pos] == 0;
    current_grid[pos] = LETTER;
    positions_used_by_word.push(pos);
    let next_letter_index =
      letter_index == WORD.length - 1 ? 0 : letter_index + 1;
    let next_word_index = next_letter_index == 0 ? word_index + 1 : word_index;
    if (next_letter_index == 0 && next_word_index == words.length) {
      // Zero marks an empty cell; complete grids have no zeros.
      if (current_grid.includes(0)) continue;
      let word_paths = Array(words.length)
        .fill(1)
        .map((v, i) => Array(words[i].length).fill(0));

      word_paths[word_index][letter_index] = pos;
      return [current_grid, word_paths];
    } else {
      let [solution, word_paths] = recursive_grid_search(
        current_grid,
        words,
        grid_size,
        number_letters_left - 1,
        pos_was_free ? number_cells_left - 1 : number_cells_left,
        pos,
        next_letter_index == 0 ? [] : positions_used_by_word,
        next_word_index,
        next_letter_index,
        cells_around_pos_lookup,
      );
      if (solution && !solution.includes(0)) {
        word_paths[word_index][letter_index] = pos;
        return [solution, word_paths];
      }
      // Undo this candidate before trying the next one.
      positions_used_by_word.pop();
      if (pos_was_free) {
        current_grid[pos] = 0;
      }
    }
  }

  return [false, false];
}

/** Try to fit all words in a grid of one size.
 * @param {string[]} words
 * @param {number} grid_size
 * @param {number[][]} cells_around_pos_lookup
 * @returns {[(string | number)[] | false, number[][] | false]}
 */
function find_grid_in_size(words, grid_size, cells_around_pos_lookup) {
  let grid = Array(grid_size * grid_size).fill(0);
  return recursive_grid_search(
    grid,
    words,
    grid_size,
    words.join("").length,
    grid_size * grid_size,
    0,
    [],
    0,
    0,
    cells_around_pos_lookup,
  );
}

/** Search grid sizes from smallest possible to largest possible.
 * @param {string[]} words
 * @returns {[(string | number)[] | false, number[][] | false, number]}
 */
export function find_grid(words) {
  const LETTERS = new Set(words.join(""));

  const grid_upper_bound = Math.floor(Math.sqrt(words.join("").length));
  const grid_lower_bound = Math.ceil(Math.sqrt(LETTERS.size));
  if (grid_upper_bound < grid_lower_bound) {
    return [false, false, 0];
  }
  for (
    let grid_size = grid_lower_bound;
    grid_size <= grid_upper_bound;
    grid_size++
  ) {
    const CELLS_AROUND_POS = Array(grid_size * grid_size)
      .fill(null)
      .map((v, i) => all_cells_around_pos(i, grid_size));
    const [RESULT, WORD_PATHS] = find_grid_in_size(
      words,
      grid_size,
      CELLS_AROUND_POS,
    );
    if (RESULT) return [RESULT, WORD_PATHS, grid_size];
  }
  return [false, false, 0];
}
