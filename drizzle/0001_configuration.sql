CREATE TABLE model_configuration (
 id INTEGER PRIMARY KEY CHECK (id=1),
 revision INTEGER NOT NULL,
 document TEXT NOT NULL
);
