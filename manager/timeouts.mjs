// Worker bootstrap is manager-owned work, not part of a mod's execution budget.
export const WORKER_STARTUP_TIMEOUT_MS = 15000;
export const MOD_ACTIVATION_TIMEOUT_MS = 3000;
export const NATIVE_UI_TIMEOUT_MS = 5000;
// A live change can stop the old worker, start its replacement, then unwind a
// failed activation. Leave transport headroom beyond those bounded operations.
export const MOD_OPERATION_TIMEOUT_MS =
  WORKER_STARTUP_TIMEOUT_MS +
  3 * MOD_ACTIVATION_TIMEOUT_MS +
  NATIVE_UI_TIMEOUT_MS +
  5000;
