export {
  distinct_values,
}

/*
 * Idea: The values of an array with every repeat removed.
 *
 * (readonly T[]) => T[]
 * Each value appears once, where it was first seen. Values are compared as a
 * Set compares them: equal strings and numbers are one value, but two objects
 * with the same contents are two.
 * Pure
 * Public
 */
function distinct_values<T>(values: readonly T[]): T[] {
  return [...new Set(values)];
}
