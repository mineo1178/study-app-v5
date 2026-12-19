import { defineConfig } from "vitest/config";

export default defineConfig({ test: { include: ["tests/study-session.emulator.ts", "tests/firestore-rules.emulator.ts", "tests/calculation-review.emulator.ts", "tests/test-review.emulator.ts", "tests/review-spacing.emulator.ts", "tests/review-manager.emulator.ts", "tests/review-initial-guard.emulator.ts", "tests/schedule-sync.emulator.ts", "tests/task-safety.emulator.ts", "tests/schedule-observations.emulator.ts"], testTimeout: 60000, hookTimeout: 30000 } });
