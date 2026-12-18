/** Rounds `n` half up to at most `dp` decimals, without trailing zeros. */
function round(n: number, dp: number) {
  const f = 10 ** dp;
  return String(Math.round(n * f + Number.EPSILON) / f);
}

/**
 * Tidies the numbers in a serving name from the source data: "236.58799999999997g"
 * becomes "236.6 g" and "150.0g" "150 g". Gram and millilitre amounts keep one
 * decimal at most; float noise elsewhere is cut to two. Names like "0.125 cup"
 * are left alone.
 */
export function tidyServingName(name: string) {
  return name
    .replace(/(\d+(?:\.\d+)?)\s*(g|ml)\b/gi, (_, n: string, unit: string) => {
      const decimals = n.split(".")[1]?.length ?? 0;
      return `${decimals >= 2 || /\.0+$/.test(n) ? round(Number(n), 1) : n} ${unit}`;
    })
    .replace(/\d+\.\d{4,}/g, (n) => round(Number(n), 2));
}
