/** 1250 → "₵12.50". Amounts are stored in pesewas. */
export const formatPesewas = (pesewas: number) => formatCedis(pesewas / 100);

export const formatCedis = (cedis: number) =>
  `${cedis < 0 ? "-" : ""}₵${Math.abs(cedis).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** What someone typed in a cedis box, in pesewas; null when the box is empty. */
export const toPesewas = (cedis: string | number | null | undefined) =>
  cedis === "" || cedis === null || cedis === undefined ? null : Math.round(Number(cedis) * 100);

/** For showing a saved amount in a cedis box. */
export const toCedisText = (pesewas: number | null | undefined) =>
  pesewas === null || pesewas === undefined ? "" : String(pesewas / 100);
