# Separate durable progress from settled history

A learner can pause, discard or correct an assessment after revealing an answer. Persist events immediately and, on completion, settle only answered first-pass outcomes exactly once in a single transaction. Keep self-assessments distinct from forgetting and record retries separately so statistics can be rebuilt without double counting, omitting submitted answer text by default.
