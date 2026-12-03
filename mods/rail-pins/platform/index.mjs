export async function activate({ capabilities, settings }) {
  await capabilities["app.ui"].mount("renderer.js", settings);
}
