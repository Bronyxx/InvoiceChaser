import "dotenv/config";
import { prisma } from "../src/lib/db.js";
import { runReminderCycle } from "../src/services/reminderWorker.js";

runReminderCycle()
  .then((s) => console.log("Cycle done:", s))
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());