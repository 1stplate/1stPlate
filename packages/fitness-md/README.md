# @1stplate/fitness-md

Reads and writes [fitness.md](../../docs/fitness-md.md), a plain-text format
for training history, and converts Strong and Hevy CSV exports to it. MIT
licensed, so other apps can use it too.

```ts
import { read, stringify } from "@1stplate/fitness-md";

const { doc } = read(text, { timeZone: "America/Los_Angeles", weightUnit: "lb" });
doc.problems; // every line it couldn't read
stringify(doc); // back to fitness.md
```

`pnpm test` runs the tests.
