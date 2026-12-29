/** "YYYY-MM-DD" → yerel gece yarısı; Excel dönüştürücüsü günü saat dilimine göre kaydırmaz. */
export const excelDay = (day: string) => `${day}T00:00:00`;
