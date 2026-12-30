# Keep durable learning data in IndexedDB

A long-lived library needs atomic writes across related records and versioned upgrades in an offline browser. Use Dexie over IndexedDB as the authority for documents, progress, preferences and learning history, with a single writer per active session and coordinated upgrades across tabs. Browser storage can be cleared, so surface write failures and make external backups available.
