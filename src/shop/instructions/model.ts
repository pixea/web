export const orderEffort = "low";
export const defaultOrderModel = "gpt-6-luna";

export function orderModel(override?: string) {
  return override?.trim() || defaultOrderModel;
}
