import { isWindowsDeviceName } from "./windows-names.mjs";

export const API_VERSION = 1;
export const MANIFEST_MAX_BYTES = 32 * 1024;
export const SETTINGS_MAX_BYTES = 32 * 1024;
const SETTING_STRING_MAX = 4096;
const identifier = /^[a-z][a-z0-9-]{0,63}$/;
const settingKey = /^[a-z][a-zA-Z0-9]{0,63}$/;
const reserved = new Set(["constructor", "prototype", "__proto__"]);
const object = (value) =>
  value !== null && typeof value === "object" && !Array.isArray(value);

export function modId(value) {
  if (
    typeof value !== "string" ||
    !identifier.test(value) ||
    isWindowsDeviceName(value)
  )
    throw Error("Invalid mod ID.");
  return value;
}

function text(value, label, max = 200) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw Error(`Invalid ${label}.`);
  return value;
}

function settingValue(field, value) {
  switch (field.type) {
    case "boolean":
      if (typeof value === "boolean") return value;
      break;
    case "string":
      if (
        typeof value === "string" &&
        value.length <= Math.min(field.maxLength ?? 500, SETTING_STRING_MAX)
      )
        return value;
      break;
    case "number":
      if (
        typeof value === "number" &&
        Number.isFinite(value) &&
        value >= (field.min ?? -Infinity) &&
        value <= (field.max ?? Infinity)
      )
        return value;
      break;
    case "select":
      if (field.options.includes(value)) return value;
      break;
  }
  throw Error(`Invalid value for ${field.label}.`);
}

export function manifest(value) {
  if (!object(value)) throw Error("The mod manifest must be an object.");
  const id = modId(value.id);
  if (!Number.isInteger(value.apiVersion) || value.apiVersion < 1)
    throw Error("Missing mod API version.");
  if (
    typeof value.version !== "string" ||
    value.version.length > 128 ||
    !/^\d+\.\d+\.\d+(?:-[a-zA-Z0-9.-]+)?$/.test(value.version)
  )
    throw Error("Invalid mod version.");
  const entry = value.entry ?? "index.mjs";
  if (
    typeof entry !== "string" ||
    entry.length > 240 ||
    !/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_-]+)*\.mjs$/.test(entry)
  )
    throw Error("The entry must be a relative .mjs file inside the package.");
  const capabilities = value.capabilities ?? [];
  if (
    !Array.isArray(capabilities) ||
    capabilities.length > 32 ||
    capabilities.some(
      (item) =>
        typeof item !== "string" || !/^[a-z][a-z0-9.-]{0,79}$/.test(item),
    ) ||
    new Set(capabilities).size !== capabilities.length
  )
    throw Error("Invalid mod capabilities.");
  if (value.settings !== undefined && !object(value.settings))
    throw Error("Invalid settings schema.");
  if (Object.keys(value.settings ?? {}).length > 64)
    throw Error("A mod supports at most 64 settings.");
  const settings = {};
  for (const [key, field] of Object.entries(value.settings ?? {})) {
    if (!settingKey.test(key) || reserved.has(key) || !object(field))
      throw Error("Invalid setting.");
    const normalized = {
      type: field.type,
      label: text(field.label, "setting label", 80),
    };
    if (field.description !== undefined)
      normalized.description = text(field.description, "setting description");
    if (field.type === "select") {
      if (
        !Array.isArray(field.options) ||
        !field.options.length ||
        field.options.length > 30 ||
        field.options.some(
          (option) =>
            typeof option !== "string" || !option || option.length > 80,
        ) ||
        new Set(field.options).size !== field.options.length
      )
        throw Error("Invalid setting options.");
      normalized.options = field.options;
    }
    for (const bound of ["min", "max", "maxLength"]) {
      if (field[bound] !== undefined) {
        if (!Number.isFinite(field[bound]))
          throw Error("Invalid setting bounds.");
        normalized[bound] = field[bound];
      }
    }
    if (
      (normalized.min ?? -Infinity) > (normalized.max ?? Infinity) ||
      (normalized.maxLength !== undefined &&
        (!Number.isInteger(normalized.maxLength) ||
          normalized.maxLength < 0 ||
          normalized.maxLength > SETTING_STRING_MAX))
    )
      throw Error("Invalid setting bounds.");
    normalized.default = settingValue(normalized, field.default);
    settings[key] = normalized;
  }
  const metadata = {};
  for (const [key, limit] of [
    ["author", 80],
    ["releaseNotes", 4000],
  ])
    if (value[key] !== undefined) metadata[key] = text(value[key], key, limit);
  if (value.source !== undefined) {
    const source = new URL(text(value.source, "source URL", 2048));
    if (source.protocol !== "https:" || source.username || source.password)
      throw Error("The source must be an HTTPS URL without credentials.");
    metadata.source = source.href;
  }
  const result = {
    ...metadata,
    id,
    apiVersion: value.apiVersion,
    version: value.version,
    entry,
    capabilities,
    settings,
    name: text(value.name, "mod name", 80),
    description: text(value.description, "mod description", 300),
    details: text(value.details ?? value.description, "mod details", 3000),
  };
  if (Buffer.byteLength(JSON.stringify(result), "utf8") > MANIFEST_MAX_BYTES)
    throw Error("Mod metadata exceeds 32 KiB.");
  return result;
}

export function settingsFor(mod, saved = {}) {
  if (!object(saved)) throw Error("Invalid saved settings.");
  const result = Object.fromEntries(
    Object.entries(mod.settings).map(([key, field]) => [
      key,
      settingValue(
        field,
        Object.hasOwn(saved, key) ? saved[key] : field.default,
      ),
    ]),
  );
  if (Buffer.byteLength(JSON.stringify(result), "utf8") > SETTINGS_MAX_BYTES)
    throw Error("Mod settings exceed 32 KiB.");
  return result;
}

export function settingsChange(mod, value) {
  if (
    !object(value) ||
    Object.keys(value).some((key) => !Object.hasOwn(mod.settings, key))
  )
    throw Error("Unknown setting.");
  return settingsFor(mod, value);
}
