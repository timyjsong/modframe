import { diagnose } from "./doctor.mjs";

try {
  console.log(JSON.stringify(diagnose(process.argv[2]), null, 2));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
