# Keep the domain core independent inside one application

Generation and review must run in tests and background workers without constructing a browser UI. Keep one package with separate document, cloze and learning modules that take explicit settings, time, randomness and history. The application supplies storage and worker adapters so React, Zustand, DOM and database dependencies stay outside the core.
