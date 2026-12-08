// Token Radar v6 — fixed 10-fold indices for the size curve.
//
// Generated from the fixed protocol: numpy default_rng(20261208), shuffle,
// array_split(10). Indices are into the 87 ratio-filtered size-curve comps
// in snapshot order. Using the same folds in Python and TypeScript makes
// the 10-fold numbers reproduce the Python validation exactly. The folds
// are a function of (n, seed) only — no validation outcome chose them.
export const SIZE_FOLDS: number[][] = [
  [10, 40, 4, 80, 39, 68, 48, 1, 57],
  [81, 77, 45, 2, 53, 59, 30, 38, 37],
  [61, 3, 21, 46, 20, 5, 76, 64, 6],
  [42, 63, 67, 62, 27, 0, 36, 65, 41],
  [49, 19, 32, 22, 85, 50, 71, 54, 86],
  [73, 26, 72, 55, 11, 84, 35, 25, 75],
  [31, 14, 70, 33, 7, 82, 29, 43, 47],
  [60, 56, 15, 13, 24, 52, 23, 79],
  [83, 12, 69, 8, 44, 18, 78, 16],
  [9, 34, 28, 74, 58, 51, 17, 66],
];
