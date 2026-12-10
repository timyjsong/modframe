// Win32 reserves these aliases in every directory, including COM/LPT names
// using the ISO-8859-1 superscript digits. Check before touching package files.
export function isWindowsDeviceName(name) {
  const stem = name.split(".", 1)[0].trimEnd();
  return /^(?:con|prn|aux|nul|conin\$|conout\$|(?:com|lpt)[1-9\u00b9\u00b2\u00b3])$/i.test(
    stem,
  );
}
