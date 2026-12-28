const FACTOR = 1.5;
const MIN_EXTRA = 500; // metres

export const isLongDetour = (length, usual) => length > usual * FACTOR && length - usual > MIN_EXTRA;
