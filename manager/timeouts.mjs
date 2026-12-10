// Worker bootstrap is manager-owned work, not part of a mod's execution budget.
export const WORKER_STARTUP_TIMEOUT_MS = 15000;
export const MOD_ACTIVATION_TIMEOUT_MS = 3000;
export const NATIVE_UI_TIMEOUT_MS = 5000;
export function replacementTimeout({
  startup = WORKER_STARTUP_TIMEOUT_MS,
  activation = MOD_ACTIVATION_TIMEOUT_MS,
  native = NATIVE_UI_TIMEOUT_MS,
  headroom = 5000,
} = {}) {
  // Stop old; start candidate; clean up candidate; start prior; clean up prior
  // if recovery also fails. Both starts include bootstrap and native mounting.
  return 2 * startup + 5 * activation + 2 * native + headroom;
}
export const MOD_OPERATION_TIMEOUT_MS = replacementTimeout();
