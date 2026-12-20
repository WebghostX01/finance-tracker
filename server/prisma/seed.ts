// Rebuilds the demo account with ~6 months of realistic transactions, right now.
// The API also does this by itself on the first demo login of each day (src/lib/demoData.ts).
//   npm run seed
import { prisma } from "../src/lib/prisma.js";
import { resetDemoAccount } from "../src/lib/demoData.js";
import { DEMO_EMAIL } from "../src/lib/demo.js";

resetDemoAccount()
  .then((r) =>
    console.log(
      `Seeded ${DEMO_EMAIL} with ${r.transactions} transactions across ${r.categories} categories, ` +
        `${r.recurringRules} recurring rules and ${r.budgets} budgets.`
    )
  )
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
