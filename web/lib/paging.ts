/** Which page numbers to offer: the first, the last, and those around where you are. 0 marks a gap. */
export function pageNumbers(current: number, last: number): number[] {
  const wanted = [...new Set([1, current - 1, current, current + 1, last])].filter((n) => n >= 1 && n <= last).sort((a, b) => a - b);
  return wanted.flatMap((n, i) => {
    const jump = i ? n - wanted[i - 1] : 1;
    // A gap of just one number shows that number; a bigger gap shows dots.
    return jump === 2 ? [n - 1, n] : jump > 2 ? [0, n] : [n];
  });
}
