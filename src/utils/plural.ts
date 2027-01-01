/** "1 fotka", "2 fotky", "5 fotiek", or "1 photo" and "2 photos". */
export const plural = (
  n: number,
  one: string,
  few: string,
  many: string = few,
) => `${n} ${n === 1 ? one : n > 1 && n < 5 ? few : many}`;
