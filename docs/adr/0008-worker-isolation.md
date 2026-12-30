# Isolate expensive analysis and regular expressions

Long notes and user expressions can occupy the browser’s main thread during typing. Run document analysis in a Web Worker and user regex in a disposable worker with a timeout controlled by its caller, keeping ordinary grading on the main thread. Cancel stale jobs, identify the failing rule and commit only a complete plan so a timeout cannot silently change the exercise.
