export const cfg = {
  get mensalidade() {
    return process.env.MENSALIDADE ?? "30.00";
  },
  get baseMonth() {
    return process.env.RODIZIO_BASE ?? "2027-01";
  },
  get mock() {
    return process.env.EFI_MOCK === "true";
  },
  get sandbox() {
    return process.env.EFI_SANDBOX === "true";
  },
};

export function brl(v: number | string): string {
  return Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}
