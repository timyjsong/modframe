import { connectService } from "./service-client.mjs";
import { setTimeout as delay } from "node:timers/promises";
import { access } from "node:fs/promises";
import path from "node:path";

async function main() {
  let client;
  try {
    client = await connectService(process.argv[2]);
    await client.close();
    for (let attempt = 0; attempt < 100; attempt++) {
      try {
        await access(path.join(process.argv[2], "service.json"));
      } catch (error) {
        if (error.code === "ENOENT") return;
        throw error;
      }
      await delay(100);
    }
    throw Error("The mod runtime has not stopped.");
  } catch (error) {
    if (!["ENOENT", "ECONNREFUSED"].includes(error.code)) throw error;
  } finally {
    client?.disconnect();
  }
}
main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
