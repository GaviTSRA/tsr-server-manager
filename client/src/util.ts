export function range(start: number, stop: number, step: number) {
  const internalStep = step || 1;
  const a = [start];
  let b = start;
  while (b < stop) {
    b += internalStep;
    a.push(b);
  }
  return a;
}
