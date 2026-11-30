/** BDT per USD when the admin has not set a rate. Kept outside the store so pure page builders can use it. */
export const DEFAULT_USD_RATE = 123;

/** The rate a page converts with: the stored rate, or the default when that is not a positive number. */
export const usableRate = (rate: number) => (Number.isFinite(rate) && rate > 0 ? rate : DEFAULT_USD_RATE);
/** "123", "110.5": the rate as typed, at most 2 decimals. */
export const rateText = (rate: number) => rate.toLocaleString("en-US", { maximumFractionDigits: 2 });
