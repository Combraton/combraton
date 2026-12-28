const names = new Map([
  ["none", "None"],
  ["minimal", "Minimal"],
  ["low", "Low"],
  ["medium", "Medium"],
  ["high", "High"],
  ["xhigh", "Extra High"],
  ["max", "Max"],
  ["ultra", "Ultra"],
]);

/**
 * What a person reads for how hard an agent thinks, such as "Extra High" for "xhigh". A level that we
 * do not know stays as its provider writes it.
 */
export const effortName = (effort: string): string => names.get(effort) ?? effort;
