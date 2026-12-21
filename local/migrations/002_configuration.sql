CREATE TABLE IF NOT EXISTS model_configuration (
 id integer PRIMARY KEY CHECK(id=1),
 revision bigint NOT NULL,
 document jsonb NOT NULL
);
