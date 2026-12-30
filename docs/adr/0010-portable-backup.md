# Version backups independently of database migrations

Users changing deployment origins need to transfer a complete library even as storage evolves. For versioned plaintext JSON backups, validate references and migrate supported versions before previewing the impact, offering a backup of the current library and requesting confirmation. Replace the library atomically and rebuild summaries, keeping backup format, storage schema, application, cloze engine and review algorithm versions independent so a schema change need not invalidate an older export.
